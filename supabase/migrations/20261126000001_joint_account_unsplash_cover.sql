-- =============================================================================
-- Tripbook: capa do Unsplash (hotlink + crédito) e despesa paga por conta conjunta
--
-- A) Capa do Unsplash em public.trips
--   * As diretrizes da API do Unsplash exigem hotlink (usar a URL da própria foto, sem copiar
--     para o nosso Storage) e crédito ao fotógrafo. Colunas novas:
--       cover_url          https://images.unsplash.com/... (≤ 2000)
--       cover_credit_name  nome do fotógrafo (1..120)
--       cover_credit_url   https://unsplash.com/... (perfil do fotógrafo, ≤ 2000)
--   * No máximo uma fonte de capa: cover_path (upload no bucket trip-covers) OU cover_url.
--     Para trocar de fonte, o mesmo UPDATE precisa zerar a outra (ex.: { cover_url, ...,
--     cover_path: null }). Apagar o objeto antigo do Storage é responsabilidade do cliente.
--   * cover_url preenchida ⇔ cover_credit_name e cover_credit_url preenchidos.
--   * URLs: só https, host exato (barra logo após o host: bloqueia images.unsplash.com.evil,
--     userinfo, porta) e só caracteres de URL (sem espaço, aspas, <, >, \).
--   * GRANT por coluna no mesmo padrão de cover_path: INSERT e UPDATE para authenticated; a
--     RLS de trips continua decidindo quem (INSERT: o próprio criador; UPDATE: owner/editor).
--
-- B) Conta conjunta: despesa paga pelo núcleo (casal/família)
--   * expenses.paid_by_household_id (nullable): FK composta (paid_by_household_id, trip_id) →
--     trip_households (id, trip_id), ou seja, núcleo da MESMA viagem.
--   * paid_by continua obrigatório (titular/quem registrou o pagamento) e, se a despesa é
--     conjunta, precisa ser membro do núcleo (`paid_by_not_in_household`).
--   * Regra de cálculo (implementada pelo motor do cliente, não armazenada): numa despesa
--     conjunta, o valor PAGO (amount_cents) é atribuído igualmente aos membros ATUAIS do núcleo
--     (trip_members.household_id = paid_by_household_id); o resto de centavos vai 1 a 1 em
--     ordem crescente de user_id. As partes devidas (expense_splits) continuam iguais ao modo
--     normal. Ex.: R$ 200 pagos pelo casal {A, B}, divididos igualmente entre A e B → cada um
--     pagou 100 e deve 100: saldo zero, sem dívida entre eles.
--   * Como o pago depende da composição ATUAL do núcleo, ela fica TRAVADA enquanto existir
--     despesa conjunta do núcleo:
--       - trigger em trip_members (INSERT ou UPDATE OF household_id): ninguém entra nem sai de
--         um núcleo com despesas conjuntas (`household_has_joint_expenses`);
--       - remover o membro / sair da viagem: `member_has_finance` (checagem estendida);
--       - apagar o núcleo: `household_has_joint_expenses` (trigger BEFORE DELETE).
--     Para mudar a composição, antes apague as despesas conjuntas ou edite-as para pagamento
--     individual.
--   * FK do núcleo pagador: ON DELETE RESTRICT (não deferível). Apagar o núcleo com despesa
--     conjunta cai antes no trigger BEFORE DELETE de trip_households, com erro estável
--     `household_has_joint_expenses`; a FK fica como rede de segurança (23503) para qualquer
--     outro caminho. Apagar a VIAGEM continua funcionando: as checagens das ações de FK
--     disparadas pelos cascades rodam no fim do comando, quando as despesas já foram apagadas
--     (coberto por teste).
--   * Concorrência: create/update_expense travam a linha do núcleo com FOR SHARE ao validar;
--     os triggers que mudam a composição (entrar, sair, remover membro) travam a linha do
--     núcleo com FOR UPDATE antes de conferir. Assim, gravar despesa conjunta e mudar a
--     composição do mesmo núcleo ficam serializados.
--   * RPCs: create_expense e update_expense ganham `p_paid_by_household_id uuid default null`
--     como ÚLTIMO parâmetro. A assinatura antiga (8 parâmetros) é removida; chamadas sem o
--     parâmetro novo (posicionais ou nomeadas) continuam funcionando pelo default.
--
-- Alternativa avaliada (não implementada): tabela expense_payers (expense_id, user_id,
-- amount_cents) com as partes PAGAS gravadas, validadas como expense_splits (soma = total).
-- Seria mais robusta (histórico imutável, sem travar a composição do núcleo, mesmo princípio
-- de "saldos a partir das partes gravadas") ao custo de mais uma tabela, mais validação e
-- payload maior. Fica registrada como evolução.
--
-- Erros novos (message estável):
--   P0001 household_not_found          núcleo inexistente ou de outra viagem (RPCs)
--   P0001 paid_by_not_in_household     paid_by não pertence ao núcleo pagador (RPCs)
--   P0001 household_has_joint_expenses entrar/sair de núcleo ou apagar núcleo com despesa
--                                      conjunta (triggers de trip_members e trip_households)
--   P0001 member_has_finance           (existente) agora também para membro de núcleo com
--                                      despesa conjunta
--   23503 (FK expenses_paid_by_household_fkey) só em caminhos fora das RPCs/triggers
-- Erros existentes das RPCs mantidos: not_authenticated, not_trip_editor, invalid_amount,
-- invalid_description, invalid_category, invalid_spent_on, invalid_split_mode, invalid_splits,
-- invalid_split_amount, invalid_split_shares, duplicate_split_user, expense_not_found,
-- paid_by_not_member, split_user_not_member, split_sum_mismatch, split_not_equal.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- A) trips: capa do Unsplash
-- -----------------------------------------------------------------------------
alter table public.trips
  add column cover_url text,
  add column cover_credit_name text,
  add column cover_credit_url text,
  add constraint trips_cover_url_unsplash
    check (
      cover_url is null
      or (
        char_length(cover_url) <= 2000
        and cover_url ~ '^https://images\.unsplash\.com/[-A-Za-z0-9._~:/?#@!$&''()*+,;=%]+$'
      )
    ),
  add constraint trips_cover_credit_name_length
    check (
      cover_credit_name is null
      or (char_length(btrim(cover_credit_name)) >= 1 and char_length(cover_credit_name) <= 120)
    ),
  add constraint trips_cover_credit_url_unsplash
    check (
      cover_credit_url is null
      or (
        char_length(cover_credit_url) <= 2000
        and cover_credit_url ~ '^https://unsplash\.com/[-A-Za-z0-9._~:/?#@!$&''()*+,;=%]+$'
      )
    ),
  add constraint trips_cover_single_source
    check (num_nonnulls(cover_path, cover_url) <= 1),
  add constraint trips_cover_credit_required
    check (
      (cover_url is null) = (cover_credit_name is null)
      and (cover_url is null) = (cover_credit_url is null)
    );

comment on column public.trips.cover_url is
  'Capa do Unsplash por hotlink (https://images.unsplash.com/...). Exclusiva com cover_path.';
comment on column public.trips.cover_credit_name is
  'Nome do fotógrafo da capa do Unsplash (obrigatório quando cover_url existe).';
comment on column public.trips.cover_credit_url is
  'Perfil do fotógrafo no Unsplash (https://unsplash.com/...), obrigatório quando cover_url existe.';

grant insert (cover_url, cover_credit_name, cover_credit_url) on table public.trips to authenticated;
grant update (cover_url, cover_credit_name, cover_credit_url) on table public.trips to authenticated;

-- -----------------------------------------------------------------------------
-- B) expenses: núcleo pagador
-- -----------------------------------------------------------------------------
alter table public.expenses
  add column paid_by_household_id uuid,
  add constraint expenses_paid_by_household_fkey
    foreign key (paid_by_household_id, trip_id)
    references public.trip_households (id, trip_id)
    on delete restrict;

comment on column public.expenses.paid_by_household_id is
  'Núcleo (conta conjunta) que pagou; null = pago só por paid_by. O pago é dividido igualmente entre os membros atuais do núcleo (resto por user_id).';

create index expenses_paid_by_household_idx on public.expenses (paid_by_household_id)
  where paid_by_household_id is not null;

-- Núcleo com despesa conjunta não é apagado (exceto junto com a viagem inteira).
create function public.trip_households_prevent_joint_orphans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Viagem sendo apagada (cascade de trips): as despesas vão junto.
  if not exists (select 1 from public.trips t where t.id = old.trip_id) then
    return old;
  end if;

  if exists (select 1 from public.expenses e where e.paid_by_household_id = old.id) then
    raise exception using errcode = 'P0001', message = 'household_has_joint_expenses';
  end if;

  return old;
end;
$$;

comment on function public.trip_households_prevent_joint_orphans() is
  'Trigger BEFORE DELETE em trip_households: impede apagar núcleo com despesa conjunta (household_has_joint_expenses).';

create trigger trip_households_prevent_joint_orphans
  before delete on public.trip_households
  for each row execute function public.trip_households_prevent_joint_orphans();

-- Composição travada: ninguém entra nem sai de núcleo com despesa conjunta.
create function public.trip_members_guard_joint_household()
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
  -- mas não os elimina: o trigger trip_members_check_household (anterior, ordem alfabética)
  -- já travou o núcleo NOVO. Duas trocas cruzadas simultâneas (h1→h2 e h2→h1) podem dar
  -- 40P01; o Postgres aborta uma delas sem inconsistência, e basta tentar de novo.
  perform 1
  from public.trip_households h
  where h.id = any (v_ids)
  order by h.id
  for update;

  if exists (
    select 1 from public.expenses e
    where e.paid_by_household_id = any (v_ids)
  ) then
    raise exception using errcode = 'P0001', message = 'household_has_joint_expenses';
  end if;

  return new;
end;
$$;

comment on function public.trip_members_guard_joint_household() is
  'Trigger BEFORE INSERT/UPDATE OF household_id em trip_members: composição de núcleo com despesa conjunta é fixa (household_has_joint_expenses).';

create trigger trip_members_guard_joint_household
  before insert or update of household_id on public.trip_members
  for each row execute function public.trip_members_guard_joint_household();

-- Remoção de membro: estende a checagem existente ao núcleo com despesa conjunta.
create or replace function public.trip_members_prevent_finance_orphans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Viagem sendo apagada (cascade de trips): os dados financeiros vão junto.
  if not exists (select 1 from public.trips t where t.id = old.trip_id) then
    return old;
  end if;

  -- Serializa com create/update_expense conjunta do mesmo núcleo (FOR SHARE no núcleo).
  if old.household_id is not null then
    perform 1
    from public.trip_households h
    where h.id = old.household_id
    for update;
  end if;

  if exists (
      select 1 from public.expenses e
      where e.trip_id = old.trip_id and e.paid_by = old.user_id
    )
    or exists (
      select 1 from public.expense_splits s
      where s.trip_id = old.trip_id and s.user_id = old.user_id
    )
    or exists (
      select 1 from public.settlements st
      where st.trip_id = old.trip_id
        and (st.from_user_id = old.user_id or st.to_user_id = old.user_id)
    )
    or (
      old.household_id is not null
      and exists (
        select 1 from public.expenses e
        where e.paid_by_household_id = old.household_id
      )
    ) then
    raise exception using errcode = 'P0001', message = 'member_has_finance';
  end if;

  return old;
end;
$$;

comment on function public.trip_members_prevent_finance_orphans() is
  'Trigger BEFORE DELETE em trip_members: impede remover membro com despesas, partes, acertos ou de núcleo com despesa conjunta (member_has_finance).';

-- -----------------------------------------------------------------------------
-- Validação do núcleo pagador (helper privado, sem GRANT: só as RPCs chamam)
-- -----------------------------------------------------------------------------
create function private.validate_expense_household(
  p_trip_id uuid,
  p_paid_by uuid,
  p_household_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_household_id is null then
    return;
  end if;

  -- FOR SHARE: a composição do núcleo não muda até o commit (os triggers de trip_members
  -- pegam FOR UPDATE nesta linha antes de conferir as despesas conjuntas).
  perform 1
  from public.trip_households h
  where h.id = p_household_id
    and h.trip_id = p_trip_id
  for share;

  -- Inexistente e de outra viagem: mesmo erro (não revela núcleos alheios).
  if not found then
    raise exception using errcode = 'P0001', message = 'household_not_found';
  end if;

  if not exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = p_paid_by
      and m.household_id = p_household_id
  ) then
    raise exception using errcode = 'P0001', message = 'paid_by_not_in_household';
  end if;
end;
$$;

comment on function private.validate_expense_household(uuid, uuid, uuid) is
  'Valida o núcleo pagador de create/update_expense: da viagem (household_not_found) e com paid_by como membro (paid_by_not_in_household).';

-- -----------------------------------------------------------------------------
-- RPCs: nova assinatura com p_paid_by_household_id (default null)
-- -----------------------------------------------------------------------------
drop function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb);
drop function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb);

create function public.create_expense(
  p_trip_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_paid_by_household_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- Não membro e viewer recebem o mesmo erro (não revela a viagem).
  -- FOR SHARE na própria linha de trip_members: o papel lido vale até o fim da transação
  -- (ver 20261125000001_finance.sql). O filtro de papel fica no WHERE: viewer e não membro
  -- não travam nenhuma linha.
  perform 1
  from public.trip_members m
  where m.trip_id = p_trip_id
    and m.user_id = v_uid
    and m.role in ('owner', 'editor')
  for share;

  if not found then
    raise exception using errcode = '42501', message = 'not_trip_editor';
  end if;

  perform private.validate_expense(
    p_trip_id, p_paid_by, p_amount_cents, p_description, p_category, p_spent_on,
    p_split_mode, p_splits
  );
  perform private.validate_expense_household(p_trip_id, p_paid_by, p_paid_by_household_id);

  insert into public.expenses as e
    (trip_id, paid_by, paid_by_household_id, amount_cents, description, category, spent_on,
     split_mode, created_by, updated_by)
  values
    (p_trip_id, p_paid_by, p_paid_by_household_id, p_amount_cents, btrim(p_description),
     p_category, p_spent_on, p_split_mode, v_uid, v_uid)
  returning e.id into v_id;

  insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents, shares)
  select v_id, p_trip_id, s.user_id, s.amount_cents, s.shares
  from private.parse_expense_splits(p_splits) s;

  return v_id;
end;
$$;

comment on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid) is
  'Owner/editor cria despesa + partes atomicamente. p_splits: [{user_id, amount_cents, shares?}]. p_paid_by_household_id: conta conjunta (opcional). Devolve o id.';

create function public.update_expense(
  p_expense_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_paid_by_household_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_trip_id uuid;
  v_role public.trip_role;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- 1) Pertencimento e permissão SEM lock: não membro e viewer nunca travam a linha.
  select e.trip_id, m.role into v_trip_id, v_role
  from public.expenses e
  join public.trip_members m
    on m.trip_id = e.trip_id
   and m.user_id = v_uid
  where e.id = p_expense_id;

  -- Despesa inexistente e despesa de viagem alheia: mesmo erro.
  if not found then
    raise exception using errcode = 'P0001', message = 'expense_not_found';
  end if;
  if v_role not in ('owner', 'editor') then
    raise exception using errcode = '42501', message = 'not_trip_editor';
  end if;

  -- 2) Só agora trava a despesa (edições concorrentes ficam em fila).
  perform 1
  from public.expenses e
  where e.id = p_expense_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'expense_not_found';
  end if;

  -- 3) Rechecagem do papel DEPOIS da trava (FOR SHARE na própria linha de trip_members).
  --    Ordem das travas: expenses → trip_members → trip_households (núcleo pagador, na
  --    validação). Ver 20261125000001_finance.sql.
  perform 1
  from public.trip_members m
  where m.trip_id = v_trip_id
    and m.user_id = v_uid
    and m.role in ('owner', 'editor')
  for share;

  if not found then
    raise exception using errcode = '42501', message = 'not_trip_editor';
  end if;

  perform private.validate_expense(
    v_trip_id, p_paid_by, p_amount_cents, p_description, p_category, p_spent_on,
    p_split_mode, p_splits
  );
  perform private.validate_expense_household(v_trip_id, p_paid_by, p_paid_by_household_id);

  update public.expenses e
     set paid_by = p_paid_by,
         paid_by_household_id = p_paid_by_household_id,
         amount_cents = p_amount_cents,
         description = btrim(p_description),
         category = p_category,
         spent_on = p_spent_on,
         split_mode = p_split_mode,
         updated_by = v_uid
   where e.id = p_expense_id;

  delete from public.expense_splits s where s.expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents, shares)
  select p_expense_id, v_trip_id, s.user_id, s.amount_cents, s.shares
  from private.parse_expense_splits(p_splits) s;

  return p_expense_id;
end;
$$;

comment on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid) is
  'Owner/editor edita a despesa (inclusive o núcleo pagador) e substitui todas as partes atomicamente. Devolve o id.';

-- -----------------------------------------------------------------------------
-- Privilégios de função
-- -----------------------------------------------------------------------------
revoke execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid)
  from public, anon;
revoke execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid)
  from public, anon;
grant execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid)
  to authenticated;
grant execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid)
  to authenticated;

revoke execute on function private.validate_expense_household(uuid, uuid, uuid)
  from public, anon, authenticated;
revoke execute on function public.trip_households_prevent_joint_orphans() from public, anon, authenticated;
revoke execute on function public.trip_members_guard_joint_household() from public, anon, authenticated;
revoke execute on function public.trip_members_prevent_finance_orphans() from public, anon, authenticated;
