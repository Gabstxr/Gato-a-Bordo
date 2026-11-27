-- =============================================================================
-- Tripbook: sincronização em tempo real por Realtime Broadcast (canais privados)
--
-- Por que Broadcast e não postgres_changes:
--   * Eventos DELETE de postgres_changes não passam pela RLS: chegam a qualquer assinante
--     da tabela com a chave primária (ids de despesa, de usuário em splits etc.).
--   * Aqui o banco manda só um AVISO por viagem e o cliente refaz a leitura pela API
--     (onde a RLS de sempre vale). Nenhuma linha nem id vai no payload.
--
-- Contrato (o frontend depende dele; mudar exige migration nova e aviso ao frontend):
--   * Tópico: 'trip:' || trips.id::text (uuid em minúsculas, como o ::text do Postgres).
--   * Canal privado (realtime.messages.private = true, cliente com `config.private: true`).
--   * Evento: 'change'. Payload: {"table": "<tabela>", "op": "INSERT"|"UPDATE"|"DELETE"}.
--   * Só broadcast: não há política para presence (presence fica negada no canal) nem
--     política de INSERT (clientes não enviam mensagens; só o banco envia).
--
-- Tabelas que avisam (trigger AFTER ... FOR EACH STATEMENT com transition tables, uma
-- mensagem por viagem distinta afetada pelo comando):
--   expenses, expense_splits, settlements, trip_households, trip_members, trip_places,
--   itinerary_items, journal_entries.
--   * expense_splits tem trigger próprio (não depende só do toque em expenses.updated_at):
--     create_expense manda expenses/INSERT + expense_splits/INSERT; update_expense manda
--     expenses/UPDATE + expense_splits/DELETE + expense_splits/INSERT. O Financeiro deve
--     reagir às duas tabelas. Escrita fora das RPCs (servidor) também avisa.
--   * trips: trigger por LINHA, só em UPDATE de title, destination, start_date, end_date,
--     currency, budget_cents, cover_path, cover_url, cover_credit_name, cover_credit_url
--     (updated_at sozinho não avisa) e em DELETE. INSERT de trips não avisa: ninguém está
--     inscrito no tópico de uma viagem que acabou de nascer.
--   * trip_invites NÃO avisa: o tópico é recebido por todos os membros, e só o owner pode
--     saber que existem convites. A tela de convites do owner continua com recarga manual.
--   * profiles NÃO avisa (troca de display_name aparece na próxima leitura).
--
-- Volume (sem explosão em operações em massa):
--   * Statement-level: reordenar um dia do Roteiro (um único UPDATE) = 1 mensagem, com
--     qualquer número de itens. Comando que não afeta linhas = 0 mensagens.
--   * Deduplicação por transação: o mesmo (tópico, tabela, op) sai uma vez só por
--     transação (chave guardada na GUC local `tripbook.realtime_sent`). N comandos iguais
--     numa RPC/transação = 1 mensagem.
--   * Apagar uma viagem cascateia para as tabelas filhas: no máximo 1 mensagem por tabela
--     filha com linhas + trips/DELETE (hoje até 9).
--   * Apagar um lugar põe itinerary_items.place_id em null (ON DELETE SET NULL): avisa
--     trip_places/DELETE e itinerary_items/UPDATE.
--
-- Autorização (RLS em realtime.messages, avaliada pelo servidor Realtime ao entrar no
-- canal com realtime.topic() = tópico do canal):
--   * SELECT para authenticated quando: extension = 'broadcast', o tópico da linha é o do
--     canal, e o tópico é 'trip:<id>' de uma viagem em que auth.uid() é membro
--     (private.my_trip_ids(), InitPlan uma vez por comando).
--   * O filtro `messages.topic = realtime.topic()` não muda nada para o servidor Realtime
--     (ele confere uma linha do próprio tópico), mas impede que, com acesso SQL direto, um
--     membro defina realtime.topic para a própria viagem e leia mensagens de outras.
--   * anon: nenhuma política. Nenhuma política de INSERT/UPDATE/DELETE.
--
-- Funções:
--   * private.realtime_broadcast_trip_change(trip, tabela, op): monta tópico/payload,
--     deduplica e chama realtime.send(payload, 'change', topic, true). SECURITY INVOKER;
--     só é chamada pelos triggers (que são SECURITY DEFINER), EXECUTE revogado de todos.
--   * private.realtime_notify_trip_rows() (statement) e private.realtime_notify_trip()
--     (linha, trips): SECURITY DEFINER porque realtime.send é SECURITY INVOKER e quem
--     escreve (authenticated) não pode inserir em realtime.messages. Não verificam
--     auth.uid(): não são chamáveis (EXECUTE revogado; só disparam como trigger) e também
--     precisam avisar escritas do servidor, sem sessão. Não leem nada além das transition
--     tables e não devolvem dados.
--   * Se o schema realtime não existir (Postgres fora do Supabase), os triggers não fazem
--     nada (to_regprocedure) e a política não é criada.
--
-- Publicação supabase_realtime: expenses e settlements (adicionadas em 20261125000001)
-- saem da publicação, se estiverem nela, para fechar o vazamento de DELETE. O frontend não
-- usa postgres_changes. Só altera a publicação; nenhum dado é apagado.
--
-- Risco residual:
--   * O servidor Realtime confere a política ao entrar no canal (e ao renovar o token). Um
--     membro removido que continua conectado segue recebendo avisos ("a tabela X mudou",
--     sem dados) até reconectar ou renovar o JWT; ao refazer a leitura, a RLS devolve 0
--     linhas. O cliente deve sair do canal ao perceber que perdeu o acesso.
--   * O aviso revela a membros o momento e a tabela de cada escrita na viagem (informação
--     que eles já conseguem pela API comparando leituras).
--   * realtime.send real engole erros (RAISE WARNING): falha de envio não desfaz a escrita;
--     o cliente perde um aviso e só sincroniza na próxima leitura/aviso.
--   * Mensagens ficam em realtime.messages (particionada por dia, limpa pelo Realtime)
--     só com {table, op}.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Envio (dedupe por transação)
-- -----------------------------------------------------------------------------
create function private.realtime_broadcast_trip_change(p_trip_id uuid, p_table text, p_op text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_topic text;
  v_key text;
  v_sent text;
begin
  if p_trip_id is null then
    return;
  end if;

  -- Fora do Supabase (sem o schema realtime) não há para onde mandar.
  if to_regprocedure('realtime.send(jsonb, text, text, boolean)') is null then
    return;
  end if;

  v_topic := 'trip:' || p_trip_id::text;
  v_key := '|' || v_topic || '/' || p_table || '/' || p_op || '|';
  v_sent := coalesce(current_setting('tripbook.realtime_sent', true), '');

  if strpos(v_sent, v_key) > 0 then
    return;
  end if;

  perform set_config('tripbook.realtime_sent', v_sent || v_key, true);

  perform realtime.send(
    jsonb_build_object('table', p_table, 'op', p_op),
    'change',
    v_topic,
    true
  );
end;
$$;

comment on function private.realtime_broadcast_trip_change(uuid, text, text) is
  'Manda {table, op} (evento change) ao tópico privado trip:<id>, uma vez por (tópico, tabela, op) por transação. Só para triggers.';

-- -----------------------------------------------------------------------------
-- Trigger por comando (tabelas com trip_id)
-- -----------------------------------------------------------------------------
create function private.realtime_notify_trip_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trip_id uuid;
begin
  if tg_op = 'INSERT' then
    for v_trip_id in select distinct n.trip_id from new_rows n loop
      perform private.realtime_broadcast_trip_change(v_trip_id, tg_table_name, tg_op);
    end loop;
  elsif tg_op = 'UPDATE' then
    for v_trip_id in
      select n.trip_id from new_rows n
      union
      select o.trip_id from old_rows o
    loop
      perform private.realtime_broadcast_trip_change(v_trip_id, tg_table_name, tg_op);
    end loop;
  elsif tg_op = 'DELETE' then
    for v_trip_id in select distinct o.trip_id from old_rows o loop
      perform private.realtime_broadcast_trip_change(v_trip_id, tg_table_name, tg_op);
    end loop;
  end if;
  return null;
end;
$$;

comment on function private.realtime_notify_trip_rows() is
  'Trigger AFTER ... FOR EACH STATEMENT (transition tables new_rows/old_rows): avisa o tópico de cada viagem afetada.';

-- -----------------------------------------------------------------------------
-- Trigger por linha (trips)
-- -----------------------------------------------------------------------------
create function private.realtime_notify_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.realtime_broadcast_trip_change(old.id, tg_table_name, tg_op);
  else
    perform private.realtime_broadcast_trip_change(new.id, tg_table_name, tg_op);
  end if;
  return null;
end;
$$;

comment on function private.realtime_notify_trip() is
  'Trigger AFTER UPDATE/DELETE FOR EACH ROW em trips: avisa o tópico da viagem.';

revoke execute on function private.realtime_broadcast_trip_change(uuid, text, text)
  from public, anon, authenticated;
revoke execute on function private.realtime_notify_trip_rows() from public, anon, authenticated;
revoke execute on function private.realtime_notify_trip() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Triggers. Um trigger por evento: o Postgres não aceita transition tables em trigger
-- com mais de um evento.
-- -----------------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'expenses', 'expense_splits', 'settlements', 'trip_households', 'trip_members',
    'trip_places', 'itinerary_items', 'journal_entries'
  ] loop
    execute format(
      'create trigger %I after insert on public.%I referencing new table as new_rows '
      || 'for each statement execute function private.realtime_notify_trip_rows()',
      v_table || '_realtime_insert', v_table
    );
    execute format(
      'create trigger %I after update on public.%I '
      || 'referencing old table as old_rows new table as new_rows '
      || 'for each statement execute function private.realtime_notify_trip_rows()',
      v_table || '_realtime_update', v_table
    );
    execute format(
      'create trigger %I after delete on public.%I referencing old table as old_rows '
      || 'for each statement execute function private.realtime_notify_trip_rows()',
      v_table || '_realtime_delete', v_table
    );
  end loop;
end;
$$;

create trigger trips_realtime_update
  after update on public.trips
  for each row
  when (
    (old.title, old.destination, old.start_date, old.end_date, old.currency, old.budget_cents,
     old.cover_path, old.cover_url, old.cover_credit_name, old.cover_credit_url)
    is distinct from
    (new.title, new.destination, new.start_date, new.end_date, new.currency, new.budget_cents,
     new.cover_path, new.cover_url, new.cover_credit_name, new.cover_credit_url)
  )
  execute function private.realtime_notify_trip();

create trigger trips_realtime_delete
  after delete on public.trips
  for each row execute function private.realtime_notify_trip();

-- -----------------------------------------------------------------------------
-- Autorização de leitura dos canais privados (só existe no Supabase)
-- -----------------------------------------------------------------------------
-- * Sem realtime.messages (Postgres fora do Supabase): NOTICE e segue sem política.
-- * realtime.messages sem realtime.topic(): schema inesperado, a migration falha.
-- * Política com o mesmo nome já existe: a migration falha (não sobrescreve nem apaga
--   política alheia; quem aplicar confere à mão).
-- * Outra política PERMISSIVA que dê SELECT a anon/authenticated/public (SELECT ou ALL):
--   permissivas somam por OR e abririam todos os tópicos privados; a migration falha.
--   Conferência pós-push (deve devolver só a política do Tripbook):
--     select policyname, permissive, cmd, roles, qual from pg_policies
--     where schemaname = 'realtime' and tablename = 'messages';
do $$
declare
  v_other text;
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages não existe: política de Broadcast do Tripbook não criada';
    return;
  end if;

  if to_regprocedure('realtime.topic()') is null then
    raise exception using
      errcode = 'P0001',
      message = 'realtime_topic_missing',
      detail = 'realtime.messages existe, mas realtime.topic() não: confira a versão do Realtime.';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'tripbook: trip members receive trip broadcasts'
  ) then
    raise exception using
      errcode = 'P0001',
      message = 'realtime_policy_already_exists',
      detail = 'A política "tripbook: trip members receive trip broadcasts" já existe; confira o conteúdo à mão.';
  end if;

  select string_agg(format('%I', p.policyname), ', ' order by p.policyname) into v_other
  from pg_policies p
  where p.schemaname = 'realtime'
    and p.tablename = 'messages'
    and p.permissive = 'PERMISSIVE'
    and p.cmd in ('SELECT', 'ALL')
    and p.roles && array['public', 'anon', 'authenticated']::name[];

  if v_other is not null then
    raise exception using
      errcode = 'P0001',
      message = 'realtime_permissive_select_policy_exists',
      detail = 'Outras políticas permissivas de leitura em realtime.messages abririam os tópicos privados: ' || v_other;
  end if;

  execute $policy$
      create policy "tripbook: trip members receive trip broadcasts"
      on realtime.messages
      for select
      to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and realtime.messages.topic = (select realtime.topic())
        and (select realtime.topic()) = any (
          array(select 'trip:' || t::text from private.my_trip_ids() t)
        )
      )
    $policy$;
end;
$$;

-- -----------------------------------------------------------------------------
-- Fecha o vazamento de DELETE do postgres_changes
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'expenses'
  ) then
    alter publication supabase_realtime drop table public.expenses;
  end if;

  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'settlements'
  ) then
    alter publication supabase_realtime drop table public.settlements;
  end if;
end;
$$;
