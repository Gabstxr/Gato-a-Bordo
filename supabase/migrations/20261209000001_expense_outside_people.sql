-- =============================================================================
-- Gato a Bordo: pessoas fora do app numa despesa (expenses.extra_people)
--
-- Pedido do produto (01/12/2026): alguém do grupo viaja sem conta no app (ex.: "minha mãe
-- não vai saber usar"). Decisão do usuário: só um CONTADOR por despesa, sem nome, sem saldo e
-- sem acertos para essa pessoa. A despesa dividida igualmente conta N pessoas a mais; a parte
-- delas não é cobrada de ninguém no app: fica por conta de quem pagou (pessoa ou conta
-- conjunta, dividida entre os membros do núcleo como o valor pago).
--
-- Exemplo: R$ 300 pagos por Ana, divididos entre Ana, Beto e 1 pessoa fora do app. Partes
-- gravadas: Ana 100, Beto 100 (soma 200). As pessoas de fora ficam com 300 − 200 = 100, que
-- o motor do cliente soma ao devido de Ana. Saldos: Ana +100, Beto −100.
--
-- Contrato (o frontend depende dele):
--   * expenses.extra_people integer not null default 0, entre 0 e 50
--     (expenses_extra_people_range); > 0 só com split_mode = 'equal'
--     (expenses_extra_people_equal_only). Linhas antigas ficam com 0: nada muda.
--   * Parte das pessoas de fora = amount_cents − soma das partes (não é coluna). Com
--     extra_people = 0 a soma continua igual ao total; com > 0, a soma pode ser menor ou igual
--     (igual quando o total é menor que o número de pessoas, ex.: 2 centavos entre 3).
--     A constraint trigger expenses_splits_consistent passa a aceitar isso.
--   * create_expense ganha p_extra_people integer default 0 e update_expense ganha
--     p_extra_people integer default null (último parâmetro). Sem ele, o comportamento antigo
--     continua (frontend publicado antes desta migration segue funcionando). No update, null
--     MANTÉM a contagem gravada se o modo continuar 'equal' (senão 0): uma aba com o bundle
--     antigo que edite uma despesa com pessoas de fora não as apaga em silêncio; como ela manda
--     partes somando o total, a validação recusa (split_not_equal) e nada muda. Validação no modo equal com k pessoas de fora e n partes:
--     q = total / (n + k); cada parte em [q, q + 1] e a parte de fora em [k·q, k·(q + 1)]
--     (todas as n + k cotas diferem no máximo 1 centavo).
--   * Erro novo: 22023 invalid_extra_people (nulo, fora de 0..50 ou > 0 fora do modo equal).
--   * O reenvio idempotente (check_expense_replay) também compara extra_people.
--
-- Ordem de deploy: esta migration antes do frontend que envia p_extra_people.
-- Rollback: só com extra_people = 0 em todas as despesas (senão o motor antigo recusa a
-- soma menor que o total); recriar as funções de 20261203000001/20261126000001 e dropar a
-- coluna.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Coluna
-- -----------------------------------------------------------------------------
alter table public.expenses
  add column extra_people integer not null default 0,
  add constraint expenses_extra_people_range check (extra_people between 0 and 50),
  add constraint expenses_extra_people_equal_only check (extra_people = 0 or split_mode = 'equal');

comment on column public.expenses.extra_people is
  'Pessoas fora do app na divisão igual (0..50). A parte delas (amount_cents − soma das partes) fica por conta de quem pagou.';

-- Escrita só pelas RPCs (expenses não tem GRANT de INSERT/UPDATE); explícito por defesa.
revoke insert (extra_people), update (extra_people) on table public.expenses from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Consistência despesa × partes no commit
-- -----------------------------------------------------------------------------
create or replace function private.assert_expense_consistent(p_expense_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_amount bigint;
  v_mode public.expense_split_mode;
  v_extra integer;
  v_count bigint;
  v_sum numeric;
  v_bad_shares bigint;
begin
  select e.amount_cents, e.split_mode, e.extra_people into v_amount, v_mode, v_extra
  from public.expenses e
  where e.id = p_expense_id;

  -- Despesa apagada (as partes vão em cascata): nada a conferir.
  if not found then
    return;
  end if;

  select
    count(*),
    coalesce(sum(s.amount_cents), 0),
    count(*) filter (
      where (v_mode = 'by_share' and s.shares is null)
         or (v_mode <> 'by_share' and s.shares is not null)
    )
  into v_count, v_sum, v_bad_shares
  from public.expense_splits s
  where s.expense_id = p_expense_id;

  if v_count = 0
    or (v_extra = 0 and v_sum <> v_amount)
    or (v_extra > 0 and v_sum > v_amount)
    or v_bad_shares > 0 then
    raise exception using
      errcode = '23514',
      message = 'expense_splits_inconsistent',
      detail = format('expense %s: total=%s soma=%s partes=%s fora=%s shares_invalidos=%s',
                      p_expense_id, v_amount, v_sum, v_count, v_extra, v_bad_shares);
  end if;
end;
$$;

comment on function private.assert_expense_consistent(uuid) is
  'Erro expense_splits_inconsistent se a despesa existe e não tem partes, shares incoerentes, ou soma ≠ total (sem pessoas de fora) / soma > total (com pessoas de fora).';

-- -----------------------------------------------------------------------------
-- Validação das RPCs (nova assinatura com p_extra_people)
-- -----------------------------------------------------------------------------
drop function private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb);

create function private.validate_expense(
  p_trip_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_extra_people integer
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_start date;
  v_end date;
  v_users uuid[];
  v_amounts bigint[];
  v_shares integer[];
  v_sum bigint;
  v_people bigint;
  v_base bigint;
  v_outside bigint;
begin
  if p_amount_cents is null or p_amount_cents <= 0 or p_amount_cents > 1000000000000 then
    raise exception using errcode = '22023', message = 'invalid_amount';
  end if;

  if p_description is null
    or char_length(btrim(p_description)) < 1
    or char_length(btrim(p_description)) > 200 then
    raise exception using errcode = '22023', message = 'invalid_description';
  end if;

  if p_category is null
    or p_category not in ('hospedagem', 'transporte', 'alimentacao', 'passeios', 'compras', 'outros') then
    raise exception using errcode = '22023', message = 'invalid_category';
  end if;

  select t.start_date, t.end_date into v_start, v_end
  from public.trips t
  where t.id = p_trip_id;

  if p_spent_on is null
    or p_spent_on < (v_start - interval '1 year')::date
    or p_spent_on > (v_end + interval '1 year')::date then
    raise exception using errcode = '22023', message = 'invalid_spent_on';
  end if;

  if p_split_mode is null then
    raise exception using errcode = '22023', message = 'invalid_split_mode';
  end if;

  if p_extra_people is null
    or p_extra_people < 0
    or p_extra_people > 50
    or (p_extra_people > 0 and p_split_mode <> 'equal') then
    raise exception using errcode = '22023', message = 'invalid_extra_people';
  end if;

  select array_agg(s.user_id), array_agg(s.amount_cents), array_agg(s.shares)
    into v_users, v_amounts, v_shares
  from private.parse_expense_splits(p_splits) s;

  if (select count(distinct u) from unnest(v_users) u) <> cardinality(v_users) then
    raise exception using errcode = '22023', message = 'duplicate_split_user';
  end if;

  if exists (select 1 from unnest(v_amounts) a where a < 0) then
    raise exception using errcode = '22023', message = 'invalid_split_amount';
  end if;

  if p_split_mode = 'by_share' then
    if exists (select 1 from unnest(v_shares) sh where sh is null or sh <= 0 or sh > 1000) then
      raise exception using errcode = '22023', message = 'invalid_split_shares';
    end if;
  elsif exists (select 1 from unnest(v_shares) sh where sh is not null) then
    raise exception using errcode = '22023', message = 'invalid_split_shares';
  end if;

  if not exists (
    select 1 from public.trip_members m
    where m.trip_id = p_trip_id and m.user_id = p_paid_by
  ) then
    raise exception using errcode = 'P0001', message = 'paid_by_not_member';
  end if;

  if exists (
    select 1
    from unnest(v_users) u
    where not exists (
      select 1 from public.trip_members m
      where m.trip_id = p_trip_id and m.user_id = u
    )
  ) then
    raise exception using errcode = 'P0001', message = 'split_user_not_member';
  end if;

  v_sum := (select sum(a) from unnest(v_amounts) a);

  -- Sem pessoas de fora: soma = total (implica ao menos uma parte > 0, total > 0).
  -- Com pessoas de fora: a parte delas é o que falta; nunca negativa.
  if (p_extra_people = 0 and v_sum <> p_amount_cents)
    or (p_extra_people > 0 and v_sum > p_amount_cents) then
    raise exception using errcode = 'P0001', message = 'split_sum_mismatch';
  end if;

  if p_split_mode = 'equal' then
    if p_extra_people = 0 then
      if (select max(a) - min(a) from unnest(v_amounts) a) > 1 then
        raise exception using errcode = 'P0001', message = 'split_not_equal';
      end if;
    else
      -- Todas as n + k cotas em [q, q + 1]: cada parte gravada e a parte de fora em
      -- [k·q, k·(q + 1)]. Como a soma é o total, isso basta.
      v_people := cardinality(v_amounts) + p_extra_people;
      v_base := p_amount_cents / v_people;
      v_outside := p_amount_cents - v_sum;
      if exists (select 1 from unnest(v_amounts) a where a < v_base or a > v_base + 1)
        or v_outside < p_extra_people * v_base
        or v_outside > p_extra_people * (v_base + 1) then
        raise exception using errcode = 'P0001', message = 'split_not_equal';
      end if;
    end if;
  end if;
end;
$$;

comment on function private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, integer) is
  'Valida os dados de create_expense/update_expense, inclusive as pessoas de fora do app (erros estáveis em message). Não checa o papel do autor.';

revoke execute on function private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, integer)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Reenvio idempotente: também compara extra_people
-- -----------------------------------------------------------------------------
drop function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid);
drop function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid);
drop function private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid);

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
  p_paid_by_household_id uuid,
  p_extra_people integer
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
     or v_row.extra_people is distinct from p_extra_people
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

comment on function private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer) is
  'Reenvio de create_expense: true = mesma despesa já gravada; false = id livre. Levanta expense_id_conflict (outra viagem/autor) ou expense_already_saved (dados diferentes).';

revoke execute on function private.check_expense_replay(uuid, uuid, uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPCs de despesa com p_extra_people (default 0)
-- -----------------------------------------------------------------------------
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
  p_expense_id uuid default null,
  p_extra_people integer default 0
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
    p_spent_on, p_split_mode, p_splits, p_paid_by_household_id, p_extra_people
  ) then
    return p_expense_id;
  end if;

  perform private.validate_expense(
    p_trip_id, p_paid_by, p_amount_cents, p_description, p_category, p_spent_on,
    p_split_mode, p_splits, p_extra_people
  );
  perform private.validate_expense_household(p_trip_id, p_paid_by, p_paid_by_household_id);

  begin
    insert into public.expenses as e
      (id, trip_id, paid_by, paid_by_household_id, amount_cents, description, category, spent_on,
       split_mode, extra_people, created_by, updated_by)
    values
      (v_id, p_trip_id, p_paid_by, p_paid_by_household_id, p_amount_cents, btrim(p_description),
       p_category, p_spent_on, p_split_mode, p_extra_people, v_uid, v_uid);
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if p_expense_id is null or v_constraint is distinct from 'expenses_pkey' then
      raise;
    end if;
    -- Outra chamada com o mesmo id gravou primeiro: mesma conferência do reenvio.
    if private.check_expense_replay(
      p_expense_id, p_trip_id, v_uid, p_paid_by, p_amount_cents, p_description, p_category,
      p_spent_on, p_split_mode, p_splits, p_paid_by_household_id, p_extra_people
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

comment on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer) is
  'Owner/editor cria despesa + partes atomicamente. p_splits: [{user_id, amount_cents, shares?}]. p_paid_by_household_id: conta conjunta (opcional). p_expense_id: id gerado no cliente para reenvio idempotente (opcional). p_extra_people: pessoas fora do app no modo equal (default 0). Devolve o id.';

create function public.update_expense(
  p_expense_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb,
  p_paid_by_household_id uuid default null,
  p_extra_people integer default null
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
  v_extra integer;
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
  select e.extra_people into v_extra
  from public.expenses e
  where e.id = p_expense_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'expense_not_found';
  end if;

  -- Sem p_extra_people (frontend antigo): mantém a contagem gravada na divisão igual.
  v_extra := case
    when p_extra_people is not null then p_extra_people
    when p_split_mode = 'equal' then v_extra
    else 0
  end;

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
    p_split_mode, p_splits, v_extra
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
         extra_people = v_extra,
         updated_by = v_uid
   where e.id = p_expense_id;

  delete from public.expense_splits s where s.expense_id = p_expense_id;

  insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents, shares)
  select p_expense_id, v_trip_id, s.user_id, s.amount_cents, s.shares
  from private.parse_expense_splits(p_splits) s;

  return p_expense_id;
end;
$$;

comment on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer) is
  'Owner/editor edita a despesa (inclusive o núcleo pagador e as pessoas de fora do app; p_extra_people null mantém a contagem gravada na divisão igual) e substitui todas as partes atomicamente. Devolve o id.';

revoke execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer)
  from public, anon;
revoke execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer)
  from public, anon;
grant execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, uuid, integer)
  to authenticated;
grant execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb, uuid, integer)
  to authenticated;
