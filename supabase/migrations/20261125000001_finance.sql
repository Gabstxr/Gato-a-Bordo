-- =============================================================================
-- Tripbook: módulo financeiro (núcleos, despesas, partes e acertos)
--
-- Modelo:
--   trips 1──* trip_households 1──* trip_members (household_id, opcional)
--   trips 1──* expenses 1──* expense_splits (uma parte por pessoa)
--   trips 1──* settlements (acertos já pagos: from_user_id pagou to_user_id)
--
-- Saldos NÃO são armazenados: o cliente calcula a partir de expenses, expense_splits e
-- settlements (motor puro em src/features/finance). O banco garante a consistência dos dados
-- que entram no cálculo.
--
-- Decisões:
--   * Moeda única por viagem (trips.currency); valores em centavos bigint, sem coluna de
--     moeda nas despesas. Teto de 10^12 centavos por valor (abaixo de 2^53, seguro em JSON/JS).
--   * Despesa + partes só são gravadas pelas RPCs create_expense/update_expense (SECURITY
--     DEFINER, VOLATILE → só POST). Não há GRANT de INSERT/UPDATE em expenses/expense_splits.
--     O servidor NÃO recalcula a divisão: valida as partes recebidas (soma = total, partes
--     ≥ 0, participantes membros, sem duplicata, regras de shares; em `equal`, as partes
--     diferem no máximo 1 centavo entre si).
--   * Garantia extra: CONSTRAINT TRIGGER DEFERRABLE INITIALLY DEFERRED confere, no fim da
--     transação, que toda despesa tem ao menos uma parte, soma das partes = total e shares
--     coerentes com split_mode. Vale para qualquer caminho, inclusive superuser.
--   * Pertencimento estrutural: paid_by, participantes e from/to dos acertos têm FK composta
--     (trip_id, user_id) → trip_members, DEFERRABLE INITIALLY DEFERRED (checada no commit, o
--     que deixa a exclusão da viagem cascatear sem depender da ordem dos cascades).
--     expense_splits guarda trip_id (desnormalizado, amarrado à despesa por FK composta) para
--     RLS sem join, índice por viagem e filtro de Realtime.
--   * spent_on: de 1 ano antes do início até 1 ano depois do fim da viagem (validado nas RPCs;
--     mudar as datas da viagem depois não invalida despesas antigas). Mesma janela para
--     settlements.paid_at (trigger).
--   * Remoção de membro com movimentação financeira (pagou, participa de alguma parte ou é
--     from/to de acerto) é IMPEDIDA: erro `member_has_finance`. Vale para remoção pelo owner,
--     saída voluntária e exclusão de conta (cascade de profiles). Apagar a viagem inteira
--     continua funcionando. Para remover, antes apague/edite as despesas e acertos.
--     Partes de 0 centavo contam como participação e também bloqueiam a remoção (a pessoa
--     segue listada na despesa; a FK composta expense_splits → trip_members exige isso).
--   * shares (by_share) serve para exibição/edição: o servidor só confere que existe e está
--     em 1..1000, NÃO confere se os valores são proporcionais às cotas.
--   * expenses.created_by e expenses.updated_by recebem auth.uid() nas RPCs (no create, os
--     dois são iguais); ON DELETE SET NULL preserva o histórico.
--   * Núcleos (trip_households, kind couple|family) são fixos na viagem. trip_members ganha
--     household_id com FK composta (household_id, trip_id) → trip_households (id, trip_id): o
--     núcleo é sempre da mesma viagem. Apagar o núcleo zera só household_id dos membros.
--     Casal tem no máximo 2 membros (`household_full`).
--   * household_id é editável por owner/editor via UPDATE de coluna. A política nova exige que
--     o papel continue o mesmo (helper que lê o papel atual), então ela não abre caminho para
--     trocar role; a troca de role segue só pela política trip_members_update_owner.
--     Defesa extra: trigger BEFORE UPDATE (trip_members_guard_role_change) recusa qualquer
--     mudança de role feita pela API por quem não é owner da viagem (`role_change_not_allowed`),
--     comparando com o OLD real da linha (fecha a janela de reavaliação concorrente do
--     EvalPlanQual, em que o helper do WITH CHECK poderia ler um papel já alterado).
--     Efeito colateral: editor tentando mudar role agora recebe erro (antes: 0 linhas);
--     owner fora das regras recebe erro de RLS, porque a linha passa no USING da política de
--     núcleo.
--   * Acertos: INSERT pela API por owner/editor ou pelo próprio from_user_id (quem pagou),
--     sempre entre membros da viagem; DELETE por owner/editor, por quem criou ou por quem
--     RECEBEU (to_user_id, para contestar um acerto registrado por outra pessoa), sempre se
--     ainda membro. Sem UPDATE (corrigir = apagar e registrar de novo). Alternativa de produto
--     a avaliar: fluxo de confirmação (coluna confirmed_at preenchida por quem recebe) em vez
--     de exclusão pelo recebedor.
--   * paid_at é uma data sem fuso: o cliente sempre envia a data LOCAL do usuário (o default
--     current_date usa o fuso do servidor, UTC, e só vale como fallback).
--   * Realtime: expenses e settlements entram na publicação supabase_realtime (se existir).
--     Eventos DELETE do Realtime não passam pela RLS: chegam a qualquer assinante só com a PK
--     (ids). O cliente deve ignorar ids que não conhece. expense_splits fica de fora de
--     propósito, porque a PK dela (expense_id, user_id) vazaria ids de usuários. Toda mudança
--     de partes atualiza a linha de expenses (updated_at/updated_by), então o cliente reage a
--     expenses.
--
-- Erros das RPCs (message estável para o frontend traduzir):
--   42501 not_authenticated | not_trip_editor
--   22023 invalid_amount | invalid_description | invalid_category | invalid_spent_on
--         | invalid_split_mode | invalid_splits | invalid_split_amount | invalid_split_shares
--         | duplicate_split_user
--   P0001 expense_not_found | paid_by_not_member | split_user_not_member | split_sum_mismatch
--         | split_not_equal | member_has_finance | household_full
--   42501 role_change_not_allowed (trigger de trip_members)
--   23514 expense_splits_inconsistent (constraint trigger no commit)
--   22023 invalid_paid_at (trigger de settlements)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.household_kind as enum ('couple', 'family');
create type public.expense_split_mode as enum ('equal', 'by_amount', 'by_share');

-- -----------------------------------------------------------------------------
-- Helper: papel de um membro qualquer, só se o usuário autenticado for da mesma viagem.
-- Usado em WITH CHECK (avalia por linha; só em escritas pontuais).
-- -----------------------------------------------------------------------------
create function private.trip_member_role(p_trip_id uuid, p_user_id uuid)
returns public.trip_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.trip_members m
  where m.trip_id = p_trip_id
    and m.user_id = p_user_id
    and exists (
      select 1
      from public.trip_members me
      where me.trip_id = p_trip_id
        and me.user_id = (select auth.uid())
    );
$$;

comment on function private.trip_member_role(uuid, uuid) is
  'Papel de p_user_id na viagem, ou null. Só responde se o usuário autenticado (auth.uid()) for membro dela.';

revoke execute on function private.trip_member_role(uuid, uuid) from public, anon;
grant execute on function private.trip_member_role(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- trip_households
-- -----------------------------------------------------------------------------
create table public.trip_households (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  kind public.household_kind not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trip_households_name_length
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 60),
  -- Alvo da FK composta de trip_members (núcleo da mesma viagem).
  constraint trip_households_id_trip_id_key unique (id, trip_id)
);

comment on table public.trip_households is
  'Núcleo de divisão (casal ou família) dentro de uma viagem. Membro sem núcleo conta sozinho.';

create index trip_households_trip_id_idx on public.trip_households (trip_id);
create unique index trip_households_trip_name_key
  on public.trip_households (trip_id, lower(btrim(name)));

create trigger trip_households_set_updated_at
  before update on public.trip_households
  for each row execute function public.set_updated_at();

alter table public.trip_members
  add column household_id uuid,
  add constraint trip_members_household_fkey
    foreign key (household_id, trip_id)
    references public.trip_households (id, trip_id)
    on delete set null (household_id);

comment on column public.trip_members.household_id is
  'Núcleo (casal/família) do membro nesta viagem; null = núcleo de si mesmo.';

create index trip_members_household_idx on public.trip_members (household_id, trip_id)
  where household_id is not null;

-- Casal: no máximo 2 membros. Trava o núcleo para serializar atribuições concorrentes.
create function public.trip_members_check_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.household_kind;
begin
  if new.household_id is null
    or (tg_op = 'UPDATE' and new.household_id is not distinct from old.household_id) then
    return new;
  end if;

  select h.kind into v_kind
  from public.trip_households h
  where h.id = new.household_id
    and h.trip_id = new.trip_id
  for update;

  -- Núcleo inexistente ou de outra viagem: a FK composta recusa.
  if not found then
    return new;
  end if;

  if v_kind = 'couple' and (
    select count(*)
    from public.trip_members m
    where m.household_id = new.household_id
      and m.user_id <> new.user_id
  ) >= 2 then
    raise exception using errcode = 'P0001', message = 'household_full';
  end if;

  return new;
end;
$$;

comment on function public.trip_members_check_household() is
  'Trigger BEFORE INSERT/UPDATE OF household_id em trip_members: casal com no máximo 2 membros.';

create trigger trip_members_check_household
  before insert or update of household_id on public.trip_members
  for each row execute function public.trip_members_check_household();

create function public.trip_households_check_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'couple' and new.kind is distinct from old.kind and (
    select count(*) from public.trip_members m where m.household_id = new.id
  ) > 2 then
    raise exception using errcode = 'P0001', message = 'household_full';
  end if;
  return new;
end;
$$;

comment on function public.trip_households_check_kind() is
  'Trigger BEFORE UPDATE OF kind em trip_households: não vira casal com mais de 2 membros.';

create trigger trip_households_check_kind
  before update of kind on public.trip_households
  for each row execute function public.trip_households_check_kind();

-- -----------------------------------------------------------------------------
-- trip_members: troca de role só pelo owner (defesa em profundidade)
--
-- A política de núcleo libera UPDATE a owner/editor e confia no WITH CHECK (papel atual via
-- helper) para não permitir troca de role. Sob concorrência, o EvalPlanQual reavalia a linha
-- e o helper poderia enxergar outro estado; este trigger compara com o OLD real da linha.
-- SECURITY INVOKER de propósito: current_user é quem executa. Vale para chamadas da API
-- (authenticated/anon) e para qualquer contexto com sessão (auth.uid() não nulo); contexto de
-- servidor sem sessão (migrations, service_role sem sub) passa. As demais regras (não mexer
-- na linha de owner, não criar owner, não mudar o próprio papel) seguem na RLS.
-- -----------------------------------------------------------------------------
create function public.trip_members_guard_role_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role
    and (
      (select auth.uid()) is not null
      or current_user in ('authenticated', 'anon')
    )
    and private.trip_role_of(old.trip_id) is distinct from 'owner' then
    raise exception using errcode = '42501', message = 'role_change_not_allowed';
  end if;
  return new;
end;
$$;

comment on function public.trip_members_guard_role_change() is
  'Trigger BEFORE UPDATE em trip_members: só o owner da viagem troca role (role_change_not_allowed).';

create trigger trip_members_guard_role_change
  before update on public.trip_members
  for each row execute function public.trip_members_guard_role_change();

-- -----------------------------------------------------------------------------
-- expenses
-- -----------------------------------------------------------------------------
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  paid_by uuid not null references public.profiles (id),
  amount_cents bigint not null,
  description text not null,
  category text not null,
  spent_on date not null,
  split_mode public.expense_split_mode not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_amount_range check (amount_cents > 0 and amount_cents <= 1000000000000),
  constraint expenses_description_length
    check (char_length(btrim(description)) >= 1 and char_length(description) <= 200),
  constraint expenses_category_valid
    check (category in ('hospedagem', 'transporte', 'alimentacao', 'passeios', 'compras', 'outros')),
  -- Alvo da FK composta de expense_splits (parte na mesma viagem da despesa).
  constraint expenses_id_trip_id_key unique (id, trip_id),
  -- Quem pagou é membro da viagem (checado no commit; ver cabeçalho).
  constraint expenses_paid_by_member_fkey
    foreign key (trip_id, paid_by) references public.trip_members (trip_id, user_id)
    deferrable initially deferred
);

comment on table public.expenses is
  'Despesa da viagem, paga por um membro. Valor em centavos na moeda da viagem. Escrita só via RPC.';
comment on column public.expenses.split_mode is
  'Modo usado pelo cliente para calcular as partes (exibição/edição); o servidor só valida as partes.';

create index expenses_trip_spent_on_idx on public.expenses (trip_id, spent_on desc);
create index expenses_trip_paid_by_idx on public.expenses (trip_id, paid_by);
create index expenses_paid_by_idx on public.expenses (paid_by);
create index expenses_created_by_idx on public.expenses (created_by) where created_by is not null;
create index expenses_updated_by_idx on public.expenses (updated_by) where updated_by is not null;

comment on column public.expenses.updated_by is
  'Último usuário que gravou a despesa pelas RPCs (no create, igual a created_by).';

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- expense_splits
-- -----------------------------------------------------------------------------
create table public.expense_splits (
  expense_id uuid not null,
  trip_id uuid not null,
  user_id uuid not null references public.profiles (id),
  amount_cents bigint not null,
  shares integer,
  primary key (expense_id, user_id),
  constraint expense_splits_amount_range check (amount_cents >= 0 and amount_cents <= 1000000000000),
  constraint expense_splits_shares_range check (shares is null or (shares > 0 and shares <= 1000)),
  constraint expense_splits_expense_fkey
    foreign key (expense_id, trip_id) references public.expenses (id, trip_id) on delete cascade,
  constraint expense_splits_user_member_fkey
    foreign key (trip_id, user_id) references public.trip_members (trip_id, user_id)
    deferrable initially deferred
);

comment on table public.expense_splits is
  'Parte de cada pessoa numa despesa. Soma das partes = expenses.amount_cents (checado no commit).';
comment on column public.expense_splits.trip_id is
  'Cópia de expenses.trip_id (garantida por FK composta) para RLS, índices e filtros de Realtime.';
comment on column public.expense_splits.shares is
  'Cotas da pessoa quando split_mode = by_share; null nos demais modos.';

create index expense_splits_trip_user_idx on public.expense_splits (trip_id, user_id);
create index expense_splits_user_id_idx on public.expense_splits (user_id);

-- -----------------------------------------------------------------------------
-- Consistência despesa × partes (no fim da transação)
-- -----------------------------------------------------------------------------
create function private.assert_expense_consistent(p_expense_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_amount bigint;
  v_mode public.expense_split_mode;
  v_count bigint;
  v_sum numeric;
  v_bad_shares bigint;
begin
  select e.amount_cents, e.split_mode into v_amount, v_mode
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

  if v_count = 0 or v_sum <> v_amount or v_bad_shares > 0 then
    raise exception using
      errcode = '23514',
      message = 'expense_splits_inconsistent',
      detail = format('expense %s: total=%s soma=%s partes=%s shares_invalidos=%s',
                      p_expense_id, v_amount, v_sum, v_count, v_bad_shares);
  end if;
end;
$$;

comment on function private.assert_expense_consistent(uuid) is
  'Erro expense_splits_inconsistent se a despesa existe e não tem partes, soma ≠ total ou shares incoerentes.';

-- SECURITY DEFINER: a checagem não pode depender da RLS de quem está no commit (uma linha
-- invisível seria tratada como "despesa apagada"). Trigger: não é chamável como RPC.
create function public.expenses_check_splits_deferred()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'expenses' then
    perform private.assert_expense_consistent(new.id);
  elsif tg_op = 'INSERT' then
    perform private.assert_expense_consistent(new.expense_id);
  elsif tg_op = 'DELETE' then
    perform private.assert_expense_consistent(old.expense_id);
  else
    perform private.assert_expense_consistent(new.expense_id);
    if old.expense_id is distinct from new.expense_id then
      perform private.assert_expense_consistent(old.expense_id);
    end if;
  end if;
  return null;
end;
$$;

comment on function public.expenses_check_splits_deferred() is
  'Constraint trigger (deferred) em expenses/expense_splits: soma das partes = total no commit.';

create constraint trigger expenses_splits_consistent
  after insert or update on public.expenses
  deferrable initially deferred
  for each row execute function public.expenses_check_splits_deferred();

create constraint trigger expense_splits_consistent
  after insert or update or delete on public.expense_splits
  deferrable initially deferred
  for each row execute function public.expenses_check_splits_deferred();

-- -----------------------------------------------------------------------------
-- settlements
-- -----------------------------------------------------------------------------
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  from_user_id uuid not null references public.profiles (id),
  to_user_id uuid not null references public.profiles (id),
  amount_cents bigint not null,
  paid_at date not null default current_date,
  note text,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint settlements_amount_range check (amount_cents > 0 and amount_cents <= 1000000000000),
  constraint settlements_distinct_users check (from_user_id <> to_user_id),
  constraint settlements_note_length check (note is null or char_length(note) <= 200),
  constraint settlements_from_member_fkey
    foreign key (trip_id, from_user_id) references public.trip_members (trip_id, user_id)
    deferrable initially deferred,
  constraint settlements_to_member_fkey
    foreign key (trip_id, to_user_id) references public.trip_members (trip_id, user_id)
    deferrable initially deferred
);

comment on table public.settlements is
  'Acerto já pago: from_user_id pagou amount_cents a to_user_id. Entra no cálculo dos saldos.';

create index settlements_trip_paid_at_idx on public.settlements (trip_id, paid_at desc);
create index settlements_trip_from_idx on public.settlements (trip_id, from_user_id);
create index settlements_trip_to_idx on public.settlements (trip_id, to_user_id);
create index settlements_from_user_idx on public.settlements (from_user_id);
create index settlements_to_user_idx on public.settlements (to_user_id);
create index settlements_created_by_idx on public.settlements (created_by) where created_by is not null;

-- paid_at na mesma janela das despesas. SECURITY INVOKER de propósito: lê trips com a RLS de
-- quem insere; não membro não enxerga a viagem, o trigger não opina e a RLS recusa (sem
-- revelar nada da viagem).
create function public.settlements_check_paid_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_start date;
  v_end date;
begin
  select t.start_date, t.end_date into v_start, v_end
  from public.trips t
  where t.id = new.trip_id;

  if found and (
    new.paid_at < (v_start - interval '1 year')::date
    or new.paid_at > (v_end + interval '1 year')::date
  ) then
    raise exception using errcode = '22023', message = 'invalid_paid_at';
  end if;
  return new;
end;
$$;

comment on function public.settlements_check_paid_at() is
  'Trigger BEFORE INSERT em settlements: paid_at entre 1 ano antes do início e 1 ano após o fim da viagem.';

create trigger settlements_check_paid_at
  before insert on public.settlements
  for each row execute function public.settlements_check_paid_at();

-- -----------------------------------------------------------------------------
-- Membro com movimentação financeira não sai da viagem
-- -----------------------------------------------------------------------------
create function public.trip_members_prevent_finance_orphans()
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
    ) then
    raise exception using errcode = 'P0001', message = 'member_has_finance';
  end if;

  return old;
end;
$$;

comment on function public.trip_members_prevent_finance_orphans() is
  'Trigger BEFORE DELETE em trip_members: impede remover membro com despesas, partes ou acertos (member_has_finance).';

create trigger trip_members_prevent_finance_orphans
  before delete on public.trip_members
  for each row execute function public.trip_members_prevent_finance_orphans();

-- -----------------------------------------------------------------------------
-- Validação das RPCs de despesa (helpers privados, sem GRANT: só as RPCs os chamam)
-- -----------------------------------------------------------------------------
create function private.parse_expense_splits(p_splits jsonb)
returns table (user_id uuid, amount_cents bigint, shares integer)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_elem jsonb;
begin
  if p_splits is null
    or jsonb_typeof(p_splits) <> 'array'
    or jsonb_array_length(p_splits) < 1
    or jsonb_array_length(p_splits) > 100 then
    raise exception using errcode = '22023', message = 'invalid_splits';
  end if;

  for v_elem in select e.value from jsonb_array_elements(p_splits) e loop
    if jsonb_typeof(v_elem) <> 'object'
      or exists (
        select 1 from jsonb_object_keys(v_elem) k
        where k not in ('user_id', 'amount_cents', 'shares')
      )
      or jsonb_typeof(v_elem -> 'user_id') is distinct from 'string'
      or (v_elem ->> 'user_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(v_elem -> 'amount_cents') is distinct from 'number'
      or (v_elem ->> 'amount_cents') !~ '^-?[0-9]{1,13}$'
      or (
        jsonb_typeof(v_elem -> 'shares') is not null
        and jsonb_typeof(v_elem -> 'shares') <> 'null'
        and (
          jsonb_typeof(v_elem -> 'shares') <> 'number'
          or (v_elem ->> 'shares') !~ '^-?[0-9]{1,6}$'
        )
      ) then
      raise exception using errcode = '22023', message = 'invalid_splits';
    end if;

    user_id := (v_elem ->> 'user_id')::uuid;
    amount_cents := (v_elem ->> 'amount_cents')::bigint;
    shares := case
      when jsonb_typeof(v_elem -> 'shares') = 'number' then (v_elem ->> 'shares')::integer
    end;
    return next;
  end loop;
end;
$$;

comment on function private.parse_expense_splits(jsonb) is
  'Converte [{user_id, amount_cents, shares?}] em linhas; formato inválido → invalid_splits.';

create function private.validate_expense(
  p_trip_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb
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

  -- Soma = total implica ao menos uma parte > 0 (total > 0).
  if (select sum(a) from unnest(v_amounts) a) <> p_amount_cents then
    raise exception using errcode = 'P0001', message = 'split_sum_mismatch';
  end if;

  if p_split_mode = 'equal'
    and (select max(a) - min(a) from unnest(v_amounts) a) > 1 then
    raise exception using errcode = 'P0001', message = 'split_not_equal';
  end if;
end;
$$;

comment on function private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb) is
  'Valida os dados de create_expense/update_expense (erros estáveis em message). Não checa o papel do autor.';

revoke execute on function private.assert_expense_consistent(uuid) from public, anon, authenticated;
revoke execute on function private.parse_expense_splits(jsonb) from public, anon, authenticated;
revoke execute on function private.validate_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPCs de despesa
-- -----------------------------------------------------------------------------
create function public.create_expense(
  p_trip_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb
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
  -- FOR SHARE na própria linha de trip_members: o papel lido vale até o fim da transação.
  -- Rebaixar o papel (UPDATE de role, que pega FOR NO KEY UPDATE) ou remover o membro (DELETE)
  -- espera este commit; se a mudança já estava em curso, esta leitura espera por ela e reavalia
  -- o filtro de papel na versão nova da linha. FOR KEY SHARE NÃO bastaria: só conflita com
  -- DELETE/mudança de chave, não com UPDATE de coluna comum como role.
  -- O filtro de papel fica no WHERE: viewer e não membro não travam nenhuma linha.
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

  insert into public.expenses as e
    (trip_id, paid_by, amount_cents, description, category, spent_on, split_mode, created_by,
     updated_by)
  values
    (p_trip_id, p_paid_by, p_amount_cents, btrim(p_description), p_category, p_spent_on,
     p_split_mode, v_uid, v_uid)
  returning e.id into v_id;

  insert into public.expense_splits (expense_id, trip_id, user_id, amount_cents, shares)
  select v_id, p_trip_id, s.user_id, s.amount_cents, s.shares
  from private.parse_expense_splits(p_splits) s;

  return v_id;
end;
$$;

comment on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb) is
  'Owner/editor cria despesa + partes atomicamente. p_splits: [{user_id, amount_cents, shares?}]. Devolve o id.';

create function public.update_expense(
  p_expense_id uuid,
  p_paid_by uuid,
  p_amount_cents bigint,
  p_description text,
  p_category text,
  p_spent_on date,
  p_split_mode public.expense_split_mode,
  p_splits jsonb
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

  -- 1) Pertencimento e permissão SEM lock: não membro e viewer nunca travam a linha (não
  --    conseguem segurar edições alheias nem medir contenção de despesas de outras viagens).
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

  -- 2) Só agora trava a despesa (edições concorrentes ficam em fila). trip_id é imutável
  --    (sem GRANT de UPDATE e a RPC não o altera); se a despesa sumiu entre 1 e 2 (DELETE
  --    concorrente), mesmo erro de inexistente.
  perform 1
  from public.expenses e
  where e.id = p_expense_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'expense_not_found';
  end if;

  -- 3) Rechecagem do papel DEPOIS da trava: o passo 1 leu sem lock, e o papel pode ter mudado
  --    enquanto esperávamos a linha da despesa. FOR SHARE na própria linha de trip_members
  --    mantém o papel até o commit (FOR KEY SHARE não serviria: não conflita com UPDATE de
  --    role, que não é coluna chave). Ordem das travas: expenses → trip_members. Só o DELETE da
  --    viagem inteira (cascade) pode travar na ordem inversa; nesse caso o detector de
  --    deadlock aborta uma das transações e nada fica inconsistente. Rebaixado ou removido nesse intervalo: not_trip_editor
  --    (era membro no passo 1, então o erro não revela nada novo).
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

  update public.expenses e
     set paid_by = p_paid_by,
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

comment on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb) is
  'Owner/editor edita a despesa e substitui todas as partes atomicamente. Devolve o id.';

revoke execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb)
  from public, anon;
revoke execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb)
  from public, anon;
grant execute on function public.create_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb)
  to authenticated;
grant execute on function public.update_expense(uuid, uuid, bigint, text, text, date, public.expense_split_mode, jsonb)
  to authenticated;

revoke execute on function public.trip_members_check_household() from public, anon, authenticated;
revoke execute on function public.trip_households_check_kind() from public, anon, authenticated;
revoke execute on function public.expenses_check_splits_deferred() from public, anon, authenticated;
revoke execute on function public.settlements_check_paid_at() from public, anon, authenticated;
revoke execute on function public.trip_members_prevent_finance_orphans() from public, anon, authenticated;
revoke execute on function public.trip_members_guard_role_change() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios de tabela
-- -----------------------------------------------------------------------------
revoke all on table public.trip_households, public.expenses, public.expense_splits, public.settlements
  from anon, authenticated;

grant select, delete on table public.trip_households to authenticated;
grant insert (trip_id, name, kind) on table public.trip_households to authenticated;
grant update (name, kind) on table public.trip_households to authenticated;

grant select, delete on table public.expenses to authenticated;
grant select on table public.expense_splits to authenticated;

grant select, delete on table public.settlements to authenticated;
grant insert (trip_id, from_user_id, to_user_id, amount_cents, paid_at, note)
  on table public.settlements to authenticated;

grant update (household_id) on table public.trip_members to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.trip_households enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_splits enable row level security;
alter table public.settlements enable row level security;

-- trip_households -------------------------------------------------------------
create policy trip_households_select_member
  on public.trip_households for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

create policy trip_households_insert_owner_or_editor
  on public.trip_households for insert
  to authenticated
  with check (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

create policy trip_households_update_owner_or_editor
  on public.trip_households for update
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))))
  with check (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

create policy trip_households_delete_owner_or_editor
  on public.trip_households for delete
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

-- trip_members: núcleo ---------------------------------------------------------
-- Owner/editor definem household_id de qualquer membro (inclusive a linha do owner e a
-- própria). O WITH CHECK exige que o papel continue igual ao atual (o helper lê a versão
-- anterior da linha): esta política nunca autoriza troca de role, que continua dependendo
-- só de trip_members_update_owner. trip_id/user_id/joined_at não têm GRANT de UPDATE.
create policy trip_members_update_household_owner_or_editor
  on public.trip_members for update
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))))
  with check (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
    and role = private.trip_member_role(trip_id, user_id)
  );

-- expenses --------------------------------------------------------------------
create policy expenses_select_member
  on public.expenses for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

-- Sem INSERT/UPDATE: só pelas RPCs. DELETE apaga as partes em cascata.
create policy expenses_delete_owner_or_editor
  on public.expenses for delete
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

-- expense_splits --------------------------------------------------------------
create policy expense_splits_select_member
  on public.expense_splits for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

-- settlements -----------------------------------------------------------------
create policy settlements_select_member
  on public.settlements for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

-- Owner/editor registram qualquer acerto; os demais membros só o que eles mesmos pagaram.
-- from e to precisam ser membros da viagem (o helper só responde a membros).
create policy settlements_insert_member
  on public.settlements for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and (
      trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
      or (
        from_user_id = (select auth.uid())
        and trip_id = any (array(select private.my_trip_ids()))
      )
    )
    and private.trip_member_role(trip_id, from_user_id) is not null
    and private.trip_member_role(trip_id, to_user_id) is not null
  );

-- Quem recebeu (to_user_id) também apaga: contesta um acerto registrado por outra pessoa.
create policy settlements_delete_owner_editor_creator_or_receiver
  on public.settlements for delete
  to authenticated
  using (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
    or (
      (created_by = (select auth.uid()) or to_user_id = (select auth.uid()))
      and trip_id = any (array(select private.my_trip_ids()))
    )
  );

-- -----------------------------------------------------------------------------
-- Realtime (só existe no Supabase; ignorado onde não houver a publicação)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.expenses, public.settlements;
  end if;
end;
$$;
