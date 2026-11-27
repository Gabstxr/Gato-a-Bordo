-- =============================================================================
-- Criação de despesa idempotente (create_expense com p_expense_id)
-- =============================================================================
-- Problema: create_expense gerava o id no servidor. Um timeout seguido de reenvio podia
-- gravar a mesma despesa duas vezes e mudar os saldos.
--
-- Solução: o cliente gera o id (crypto.randomUUID()) e o reenvia em todas as tentativas do
-- mesmo formulário, no novo parâmetro p_expense_id (opcional, default null; sem ele o
-- comportamento antigo continua, então o frontend publicado antes desta migration segue
-- funcionando).
--
-- Regras com p_expense_id:
--   * id livre: cria normalmente com esse id.
--   * id já usado por uma despesa da MESMA viagem criada pelo MESMO usuário:
--       - mesmos dados (pagador, núcleo pagador, valor, descrição sem espaços nas pontas,
--         categoria, data, modo e o mesmo conjunto de partes): devolve o id sem gravar nada
--         (sem broadcast, sem contar no limite too_many_expenses);
--       - dados diferentes: P0001 expense_already_saved (a primeira tentativa já gravou; o
--         cliente manda a pessoa conferir e editar a despesa, nada é sobrescrito em silêncio).
--   * id usado por outra viagem ou por outro autor: P0001 expense_id_conflict (não diz qual).
--   * Duas chamadas simultâneas com o mesmo id: a segunda espera a primeira na pkey e cai na
--     mesma conferência (unique_violation em expenses_pkey).
--
-- A conferência acontece depois da checagem de papel (viewer e não membro continuam
-- recebendo not_trip_editor e não descobrem nada) e antes da validação do payload.
-- Ordem de travas inalterada: trip_members (FOR SHARE) → trip_households (validação).
-- A conferência não trava a despesa existente.
--
-- Ordem de deploy: esta migration antes do frontend que envia p_expense_id.
-- =============================================================================

drop function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid);

-- Conferência do reenvio: devolve true se a despesa p_expense_id existe com os mesmos dados.
-- Levanta expense_id_conflict ou expense_already_saved; devolve false se o id está livre.
create function private.check_expense_replay(
  p_expense_id uuid,
  p_trip_id uuid,
  p_uid uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_paid_by_household_id uuid
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row public.expenses%rowtype;
begin
  select e.* into v_row from public.expenses e where e.id = p_expense_id;
  if not found then
    return false;
  end if;

  if v_row.trip_id <> p_trip_id or v_row.created_by <> p_uid then
    raise exception using errcode = 'P0001', message = 'expense_id_conflict';
  end if;

  if v_row.paid_by is distinct from p_paid_by
     or v_row.paid_by_household_id is distinct from p_paid_by_household_id
     or v_row.amount_cents is distinct from p_amount_cents
     or v_row.description is distinct from btrim(p_description)
     or v_row.category is distinct from p_category
     or v_row.spent_on is distinct from p_spent_on
     or v_row.split_mode is distinct from p_split_mode
     -- Mesma quantidade de partes: o EXCEPT abaixo compara conjuntos e não veria uma parte
     -- repetida no payload.
     or (select count(*) from private.parse_expense_splits(p_splits))
        <> (select count(*) from public.expense_splits x where x.expense_id = p_expense_id)
     or exists (
       select s.user_id, s.amount_cents, s.shares from private.parse_expense_splits(p_splits) s
       except
       select x.user_id, x.amount_cents, x.shares from public.expense_splits x
        where x.expense_id = p_expense_id
     )
     or exists (
       select x.user_id, x.amount_cents, x.shares from public.expense_splits x
        where x.expense_id = p_expense_id
       except
       select s.user_id, s.amount_cents, s.shares from private.parse_expense_splits(p_splits) s
     )
  then
    raise exception using errcode = 'P0001', message = 'expense_already_saved';
  end if;

  return true;
end;
$$;

comment on function private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid) is
  'Reenvio de create_expense: true = mesma despesa já gravada; false = id livre. Levanta expense_id_conflict (outra viagem/autor) ou expense_already_saved (dados diferentes).';

create function public.create_expense(
  p_trip_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_paid_by_household_id uuid default null,
  p_expense_id uuid default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid := coalesce(p_expense_id, gen_random_uuid());
  v_constraint text;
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

  -- Reenvio da mesma despesa: devolve o id sem gravar de novo.
  if p_expense_id is not null and private.check_expense_replay(
    p_expense_id, p_trip_id, v_uid, p_paid_by, p_amount_cents, p_description, p_category,
    p_spent_on, p_split_mode, p_splits, p_paid_by_household_id
  ) then
    return p_expense_id;
  end if;

  perform private.validate_expense(
    p_trip_id, p_paid_by, p_amount_cents, p_description, p_category, p_spent_on,
    p_split_mode, p_splits
  );
  perform private.validate_expense_household(p_trip_id, p_paid_by, p_paid_by_household_id);

  begin
    insert into public.expenses as e
      (id, trip_id, paid_by, paid_by_household_id, amount_cents, description, category, spent_on,
       split_mode, created_by, updated_by)
    values
      (v_id, p_trip_id, p_paid_by, p_paid_by_household_id, p_amount_cents, btrim(p_description),
       p_category, p_spent_on, p_split_mode, v_uid, v_uid);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if p_expense_id is null or v_constraint is distinct from 'expenses_pkey' then
      raise;
    end if;
    -- Outra chamada com o mesmo id gravou primeiro: mesma conferência do reenvio.
    if private.check_expense_replay(
      p_expense_id, p_trip_id, v_uid, p_paid_by, p_amount_cents, p_description, p_category,
      p_spent_on, p_split_mode, p_splits, p_paid_by_household_id
    ) then
      return p_expense_id;
    end if;
    raise;
  end;

  insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents, shares)
  select v_id, p_trip_id, s.user_id, s.amount_cents, s.shares
  from private.parse_expense_splits(p_splits) s;

  return v_id;
end;
$$;

comment on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid) is
  'Owner/editor cria despesa + partes atomicamente. p_splits: [{user_id, amount_cents, shares?}]. p_paid_by_household_id: conta conjunta (opcional). p_expense_id: id gerado no cliente para reenvio idempotente (opcional). Devolve o id.';

revoke execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid)
  from public, anon;
grant execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid)
  to authenticated;

revoke execute on function private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid)
  from public, anon, authenticated;
