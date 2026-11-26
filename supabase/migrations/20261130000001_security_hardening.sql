-- =============================================================================
-- Tripbook: endurecimento de segurança (achados da auditoria)
--
-- Nenhuma migration anterior é editada; aqui só triggers novos, `create or replace` de
-- funções existentes, troca de GRANT e recriação de duas políticas do bucket trip-covers.
--
-- 1) Limites para que nenhuma leitura passe de 1000 linhas (max_rows do PostgREST):
--    * expenses: até 1000 por viagem (`too_many_expenses`). Trigger BEFORE INSERT em
--      expenses; a RPC create_expense não muda (o INSERT dela dispara o trigger).
--    * settlements: até 1000 por viagem (`too_many_settlements`) e, para conter abuso de um
--      único membro, até 200 registrados pelo mesmo created_by na viagem
--      (`too_many_settlements_by_user`, erro próprio para a UI dizer "você já registrou o
--      máximo" em vez de "a viagem está cheia"). O teto da viagem é conferido primeiro.
-- 2) `currency_locked`: trocar trips.currency é recusado quando a viagem tem despesa ou
--    acerto (os valores gravados perderiam o sentido; não há conversão de câmbio).
-- 3) Limites de quantidade:
--    * trips: até 200 criadas por usuário (`too_many_trips`, conta por created_by).
--    * trip_households: até 50 por viagem (`too_many_households`).
--    * bucket trip-covers: até 20 objetos por pasta de viagem (`too_many_cover_uploads`).
--      As políticas de INSERT e UPDATE do bucket são recriadas: o UPDATE (upsert/mover)
--      também confere o teto, senão bastaria subir numa viagem e mover para outra. Não contam
--      para o teto: a própria linha (mesmo id, caminho do UPDATE) e o objeto que já existe com
--      o mesmo name (caminho do INSERT). O upsert do Storage API é um
--      INSERT ... ON CONFLICT (bucket_id, name) DO UPDATE: o WITH CHECK de INSERT roda sobre a
--      linha proposta (id novo) antes de detectar o conflito, e o do UPDATE roda sobre a linha
--      atualizada. Com as duas exclusões, sobrescrever um arquivo existente (upsert ou UPDATE
--      puro) funciona com a pasta cheia; um name novo continua recusado.
-- 4) trip_members_guard_joint_household: filtra por trip_id no FOR UPDATE de trip_households
--    e na consulta de expenses (antes só pelo id do núcleo; o id já é único, então é defesa
--    em profundidade e melhor uso de índice, sem mudança de comportamento).
-- 5) handle_new_user: sem nome nos metadados (display_name, full_name ou name), o nome padrão
--    é 'Viajante' (antes era a parte do e-mail antes do @, que outros membros da viagem
--    enxergam). Perfis existentes não são alterados.
-- 6) profiles.avatar_url: o app não grava avatar_url em nenhum lugar. O GRANT de UPDATE da
--    coluna é revogado de authenticated (a API passa a receber 42501 "permission denied").
--    Os valores existentes ficam como estão e o CHECK https continua valendo. Quando houver
--    upload de avatar, a escrita deve vir com um bucket próprio (caminho validado) ou com o
--    CHECK restrito ao host do Storage.
--
-- Padrão dos triggers de limite (o mesmo de trip_places, itinerary_items e journal_entries):
--   * SECURITY DEFINER, search_path = '': contam todas as linhas, não só as visíveis.
--   * Com sessão, só travam/contam se quem escreve tem permissão para aquela escrita. Viewer
--     (onde não pode escrever) e não membro não travam a viagem alheia nem descobrem, pelo
--     erro, quantas linhas ela tem: o trigger não opina e a RLS (ou a RPC) recusa.
--   * Sem sessão (servidor, migrations) também conferem, porque não há RLS para recusar depois.
--   * Serialização: FOR NO KEY UPDATE na linha de trips (limites por viagem) ou na linha de
--     profiles (limite de viagens por usuário). Não bloqueia inserts em tabelas filhas, que
--     só pedem KEY SHARE pela FK. A troca de moeda (UPDATE de trips) pega a mesma trava da
--     linha da viagem, então não corre em paralelo com a criação de despesa ou acerto.
--   * Ordem de travas em create_expense: trip_members (FOR SHARE) → trip_households (FOR
--     SHARE, conta conjunta) → trips (FOR NO KEY UPDATE, novo). Apagar a viagem trava trips e
--     depois cascateia para trip_members: em corrida com create_expense pode dar 40P01 (o
--     Postgres aborta uma das duas; nada fica inconsistente). Mesmo risco já aceito no Roteiro.
--
-- Erros novos (message estável para o frontend traduzir):
--   P0001 too_many_expenses             viagem já tem 1000 despesas (create_expense)
--   P0001 too_many_settlements          viagem já tem 1000 acertos (INSERT em settlements)
--   P0001 too_many_settlements_by_user  quem registra já criou 200 acertos nesta viagem
--   P0001 currency_locked               UPDATE de trips.currency com despesa ou acerto
--   P0001 too_many_trips                usuário já criou 200 viagens (INSERT em trips)
--   P0001 too_many_households           viagem já tem 50 núcleos (INSERT em trip_households)
--   P0001 too_many_cover_uploads        pasta da viagem no bucket trip-covers já tem 20
--                                       objetos (upload/mover pelo Storage; ver nota abaixo)
--   42501 permission denied             UPDATE de profiles.avatar_url pela API
--
-- Nota sobre too_many_cover_uploads: o erro é levantado dentro da política do Storage. O
-- Storage API pode não repassar o `message` do Postgres ao cliente (costuma responder com
-- erro genérico de banco). O frontend deve tratar a falha de upload de capa genericamente e,
-- se o texto vier, traduzi-lo.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1a) expenses: até 1000 por viagem
-- -----------------------------------------------------------------------------
create function public.expenses_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Com sessão: só owner/editor (a RPC já confere; defesa em profundidade). Os demais não
  -- travam nada; o caminho deles termina antes, em not_trip_editor.
  if v_uid is not null and not exists (
    select 1
    from public.trip_members m
    where m.trip_id = new.trip_id
      and m.user_id = v_uid
      and m.role in ('owner', 'editor')
  ) then
    return new;
  end if;

  -- Serializa criações concorrentes e a troca de moeda (viagem inexistente: a FK recusa).
  perform 1 from public.trips t where t.id = new.trip_id for no key update;

  if (select count(*) from public.expenses e where e.trip_id = new.trip_id) >= 1000 then
    raise exception using errcode = 'P0001', message = 'too_many_expenses';
  end if;

  return new;
end;
$$;

comment on function public.expenses_enforce_limit() is
  'Trigger BEFORE INSERT em expenses: até 1000 despesas por viagem (too_many_expenses).';

create trigger expenses_enforce_limit
  before insert on public.expenses
  for each row execute function public.expenses_enforce_limit();

-- -----------------------------------------------------------------------------
-- 1b) settlements: até 1000 por viagem e até 200 por created_by na viagem
-- -----------------------------------------------------------------------------
create function public.settlements_enforce_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Com sessão: só quem a política de INSERT aceitaria quanto ao papel (owner/editor, ou o
  -- próprio from_user_id membro). Não membro e membro registrando pagamento de outra pessoa
  -- sem ser owner/editor não travam nem descobrem a contagem; a RLS recusa.
  if v_uid is not null and not exists (
    select 1
    from public.trip_members m
    where m.trip_id = new.trip_id
      and m.user_id = v_uid
      and (m.role in ('owner', 'editor') or new.from_user_id = v_uid)
  ) then
    return new;
  end if;

  perform 1 from public.trips t where t.id = new.trip_id for no key update;

  if (select count(*) from public.settlements s where s.trip_id = new.trip_id) >= 1000 then
    raise exception using errcode = 'P0001', message = 'too_many_settlements';
  end if;

  if new.created_by is not null and (
    select count(*)
    from public.settlements s
    where s.trip_id = new.trip_id
      and s.created_by = new.created_by
  ) >= 200 then
    raise exception using errcode = 'P0001', message = 'too_many_settlements_by_user';
  end if;

  return new;
end;
$$;

comment on function public.settlements_enforce_limits() is
  'Trigger BEFORE INSERT em settlements: até 1000 acertos por viagem (too_many_settlements) e 200 por created_by na viagem (too_many_settlements_by_user).';

create trigger settlements_enforce_limits
  before insert on public.settlements
  for each row execute function public.settlements_enforce_limits();

-- -----------------------------------------------------------------------------
-- 2) trips.currency travada quando há movimentação financeira
--
-- Só owner/editor chegam aqui pela API (a RLS de UPDATE filtra as linhas antes do trigger),
-- então o erro não revela nada a viewer ou não membro. A linha da viagem já está travada pelo
-- próprio UPDATE; as criações de despesa e acerto pedem a mesma trava, e as consultas abaixo
-- (função VOLATILE, READ COMMITTED) enxergam o que foi confirmado enquanto se esperava.
-- -----------------------------------------------------------------------------
create function public.trips_guard_currency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency is not distinct from old.currency then
    return new;
  end if;

  if exists (select 1 from public.expenses e where e.trip_id = old.id)
    or exists (select 1 from public.settlements s where s.trip_id = old.id) then
    raise exception using errcode = 'P0001', message = 'currency_locked';
  end if;

  return new;
end;
$$;

comment on function public.trips_guard_currency() is
  'Trigger BEFORE UPDATE OF currency em trips: recusa trocar a moeda se a viagem tem despesa ou acerto (currency_locked).';

create trigger trips_guard_currency
  before update of currency on public.trips
  for each row execute function public.trips_guard_currency();

-- -----------------------------------------------------------------------------
-- 3a) trips: até 200 criadas por usuário
-- -----------------------------------------------------------------------------
create function public.trips_enforce_creator_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Com sessão, created_by de outra pessoa é recusado pela RLS e por handle_new_trip; não
  -- trava o perfil alheio.
  if v_uid is not null and new.created_by is distinct from v_uid then
    return new;
  end if;

  -- Serializa criações concorrentes do mesmo usuário (perfil inexistente: a FK recusa).
  perform 1 from public.profiles p where p.id = new.created_by for no key update;

  if (select count(*) from public.trips t where t.created_by = new.created_by) >= 200 then
    raise exception using errcode = 'P0001', message = 'too_many_trips';
  end if;

  return new;
end;
$$;

comment on function public.trips_enforce_creator_limit() is
  'Trigger BEFORE INSERT em trips: até 200 viagens criadas por usuário (too_many_trips).';

create trigger trips_enforce_creator_limit
  before insert on public.trips
  for each row execute function public.trips_enforce_creator_limit();

-- -----------------------------------------------------------------------------
-- 3b) trip_households: até 50 por viagem
-- -----------------------------------------------------------------------------
create function public.trip_households_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null and not exists (
    select 1
    from public.trip_members m
    where m.trip_id = new.trip_id
      and m.user_id = v_uid
      and m.role in ('owner', 'editor')
  ) then
    return new;
  end if;

  perform 1 from public.trips t where t.id = new.trip_id for no key update;

  if (select count(*) from public.trip_households h where h.trip_id = new.trip_id) >= 50 then
    raise exception using errcode = 'P0001', message = 'too_many_households';
  end if;

  return new;
end;
$$;

comment on function public.trip_households_enforce_limit() is
  'Trigger BEFORE INSERT em trip_households: até 50 núcleos por viagem (too_many_households).';

create trigger trip_households_enforce_limit
  before insert on public.trip_households
  for each row execute function public.trip_households_enforce_limit();

-- -----------------------------------------------------------------------------
-- 3c) bucket trip-covers: até 20 objetos por pasta de viagem
--
-- Mesma regra de caminho da política original (uma pasta e um arquivo; a pasta é igual a
-- id::text de uma viagem em que o usuário é owner/editor), agora numa função para contar com
-- trava. VOLATILE pelo mesmo motivo de can_upload_journal_photo: o count(*) depois da trava
-- precisa de snapshot novo. A trava (advisory, de transação) só é pedida depois de confirmar
-- que quem chama é owner/editor da viagem da pasta, então ninguém trava a pasta alheia; viewer
-- e não membro recebem false (erro de RLS) sem saber quantos objetos existem. A chave da
-- trava tem o prefixo do bucket para não colidir com as do trip-journal.
-- p_id/p_name: id e name da linha que está sendo gravada. Fora da contagem ficam a própria
-- linha (o.id = p_id: UPDATE no lugar, mover, ramo DO UPDATE do upsert) e o objeto com o mesmo
-- name (INSERT do upsert: a linha proposta tem id novo, mas vai sobrescrever a existente; se
-- não houver ON CONFLICT, o INSERT cai na unique (bucket_id, name), então não abre vaga extra).
-- -----------------------------------------------------------------------------
create function private.can_write_trip_cover(p_bucket_id text, p_name text, p_id uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_folder text;
begin
  if v_uid is null
    or p_bucket_id is distinct from 'trip-covers'
    or p_name is null
    or p_name !~ '^[^/]+/[^/]+$' then
    return false;
  end if;

  v_folder := split_part(p_name, '/', 1);

  -- Comparação de texto, sem cast que possa falhar: a pasta precisa ser id::text (uuid
  -- canônico, hex minúsculo) de uma viagem em que o usuário é owner/editor.
  if not exists (
    select 1
    from public.trip_members m
    where m.trip_id::text = v_folder
      and m.user_id = v_uid
      and m.role in ('owner', 'editor')
  ) then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('trip-covers/' || v_folder, 0));

  -- Curingas: só o padrão é interpretado pelo LIKE, e ele é v_folder || '/%'. v_folder já foi
  -- conferido acima como igual a trip_id::text (uuid canônico: hex minúsculo e '-'), então
  -- não tem '%', '_' nem '\'; o único curinga é o '%' final. '%'/'_' dentro de o.name são só
  -- caracteres do texto comparado e não alteram a contagem.
  if (
    select count(*)
    from storage.objects o
    where o.bucket_id = 'trip-covers'
      and o.name like v_folder || '/%'
      and o.id is distinct from p_id
      and o.name is distinct from p_name
  ) >= 20 then
    raise exception using errcode = 'P0001', message = 'too_many_cover_uploads';
  end if;

  return true;
end;
$$;

comment on function private.can_write_trip_cover(text, text, uuid) is
  'Políticas de INSERT/UPDATE do bucket trip-covers: owner/editor da viagem da pasta; até 20 objetos por pasta (too_many_cover_uploads).';

revoke execute on function private.can_write_trip_cover(text, text, uuid) from public, anon;
grant execute on function private.can_write_trip_cover(text, text, uuid) to authenticated;

-- Recriação das políticas (remover uma política não apaga dados). O USING do UPDATE continua
-- igual ao original; só o WITH CHECK passa a conferir o teto.
drop policy trip_covers_insert_owner_or_editor on storage.objects;
drop policy trip_covers_update_owner_or_editor on storage.objects;

create policy trip_covers_insert_owner_or_editor
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'trip-covers'
    and private.can_write_trip_cover(bucket_id, name, id)
  );

create policy trip_covers_update_owner_or_editor
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (
      array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])::text)
    )
  )
  with check (
    bucket_id = 'trip-covers'
    and private.can_write_trip_cover(bucket_id, name, id)
  );

-- -----------------------------------------------------------------------------
-- 4) trip_members_guard_joint_household: escopo pela viagem
-- -----------------------------------------------------------------------------
create or replace function public.trip_members_guard_joint_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid := case when tg_op = 'UPDATE' then old.household_id end;
  v_ids uuid[];
begin
  if new.household_id is not distinct from v_old then
    return new;
  end if;

  -- Viagem sendo apagada (cascade: o núcleo apagado zera household_id dos membros).
  if not exists (select 1 from public.trips t where t.id = new.trip_id) then
    return new;
  end if;

  v_ids := array_remove(array[v_old, new.household_id], null);

  -- Serializa com create/update_expense (FOR SHARE no núcleo). A ordem por id reduz deadlocks,
  -- mas não os elimina (ver 20261126000001_joint_account_unsplash_cover.sql). trip_id é
  -- imutável em trip_members e a FK composta garante núcleo da mesma viagem; o filtro por
  -- viagem é defesa em profundidade e usa os índices por viagem.
  perform 1
  from public.trip_households h
  where h.trip_id = new.trip_id
    and h.id = any (v_ids)
  order by h.id
  for update;

  if exists (
    select 1 from public.expenses e
    where e.trip_id = new.trip_id
      and e.paid_by_household_id = any (v_ids)
  ) then
    raise exception using errcode = 'P0001', message = 'household_has_joint_expenses';
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5) handle_new_user: nome padrão sem dados do e-mail
-- Só afeta cadastros novos; perfis existentes não são alterados. O cadastro do app envia
-- options.data.display_name (src/features/auth/auth-provider.tsx); OAuth costuma mandar
-- full_name/name.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text;
begin
  v_name := coalesce(
    nullif(btrim(v_meta ->> 'display_name'), ''),
    nullif(btrim(v_meta ->> 'full_name'), ''),
    nullif(btrim(v_meta ->> 'name'), '')
  );
  v_name := btrim(left(coalesce(v_name, 'Viajante'), 80));
  -- Nome só de espaços depois do corte em 80: cai no padrão (o CHECK exige 1 caractere).
  if v_name = '' then
    v_name := 'Viajante';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, v_name);

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Trigger AFTER INSERT em auth.users: cria public.profiles (display_name, full_name ou name do metadata; senão Viajante).';

-- -----------------------------------------------------------------------------
-- 6) profiles.avatar_url: sem escrita pela API
-- -----------------------------------------------------------------------------
revoke update (avatar_url) on table public.profiles from authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios de função (triggers não são chamáveis como RPC)
-- -----------------------------------------------------------------------------
revoke execute on function public.expenses_enforce_limit() from public, anon, authenticated;
revoke execute on function public.settlements_enforce_limits() from public, anon, authenticated;
revoke execute on function public.trips_guard_currency() from public, anon, authenticated;
revoke execute on function public.trips_enforce_creator_limit() from public, anon, authenticated;
revoke execute on function public.trip_households_enforce_limit() from public, anon, authenticated;
revoke execute on function public.trip_members_guard_joint_household() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
