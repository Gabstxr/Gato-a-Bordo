-- =============================================================================
-- Tripbook: perfis, viagens e membros de viagem (com RLS)
--
-- Modelo:
--   auth.users 1──1 public.profiles 1──* public.trip_members *──1 public.trips
--
-- Papéis por viagem (public.trip_role):
--   owner  → lê, edita e apaga a viagem; gerencia membros (exceto linhas de owner)
--   editor → lê e edita a viagem; pode sair da viagem
--   viewer → só lê; pode sair da viagem
--
-- Decisões:
--   * O criador vira owner por trigger SECURITY DEFINER (resolve o ovo-galinha da RLS:
--     sem linha em trip_members ninguém passaria nas políticas de membro).
--   * Uma viagem tem exatamente um owner (índice único parcial). Transferir ou adicionar
--     owner fica para uma função futura; pelas políticas, ninguém mexe em linha de owner
--     (o owner também não sai da viagem).
--   * Privilégios explícitos: revoga tudo de anon/authenticated e concede só o que as
--     políticas cobrem. Colunas graváveis são restringidas por GRANT de coluna (id,
--     created_by, created_at e updated_at não são editáveis via API).
--   * Helpers SECURITY DEFINER ficam no schema `private`, que não é exposto pela API
--     (PostgREST só expõe os schemas configurados, como public), para não virarem RPC.
--   * Políticas guiadas pelo usuário: em vez de chamar uma função por linha
--     (`is_trip_member(id)`), comparam com o array de viagens do usuário, calculado uma
--     vez por comando (InitPlan) e indexável: `id = any (array(select private.my_trip_ids()))`.
--   * anon não tem nenhum privilégio nestas tabelas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Schema privado para helpers (não exposto pela API)
-- -----------------------------------------------------------------------------
create schema if not exists private;

comment on schema private is
  'Helpers internos (SECURITY DEFINER) usados pelas políticas de RLS. Não exposto pela API.';

revoke all on schema private from public;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- Trigger genérico de updated_at
-- -----------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger BEFORE UPDATE: atualiza a coluna updated_at.';

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length
    check (char_length(btrim(display_name)) >= 1 and char_length(display_name) <= 80),
  -- Só URLs https (bloqueia javascript:, data:, http: etc. renderizados em <img src>).
  constraint profiles_avatar_url_https
    check (
      avatar_url is null
      or (char_length(avatar_url) <= 2048 and avatar_url ~ '^https://[^[:space:]]+$')
    )
);

comment on table public.profiles is 'Perfil público do usuário (1:1 com auth.users), criado por trigger no cadastro.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Cria o profile no cadastro. Roda no contexto do Auth (auth.uid() é nulo aqui), por isso
-- não há verificação de auth.uid(): a função só é acionável pelo trigger em auth.users.
-- Nome: display_name, full_name ou name do metadata (OAuth costuma mandar full_name/name);
-- senão, a parte do e-mail antes do @; senão, 'Viajante'.
create function public.handle_new_user()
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
    nullif(btrim(v_meta ->> 'name'), ''),
    nullif(btrim(split_part(coalesce(new.email, ''), '@', 1)), '')
  );
  v_name := btrim(left(coalesce(v_name, 'Viajante'), 80));

  insert into public.profiles (id, display_name)
  values (new.id, v_name);

  return new;
end;
$$;

comment on function public.handle_new_user() is
  'Trigger AFTER INSERT em auth.users: cria public.profiles (nome do metadata ou do e-mail).';

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- trips
-- -----------------------------------------------------------------------------
create type public.trip_role as enum ('owner', 'editor', 'viewer');

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  destination text not null,
  start_date date not null,
  end_date date not null,
  currency text not null default 'BRL',
  budget_cents bigint,
  cover_path text,
  -- restrict: um usuário com viagens criadas não pode ser apagado até que a autoria
  -- seja tratada (função futura de transferência/exclusão de conta).
  created_by uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_title_length
    check (char_length(btrim(title)) >= 1 and char_length(title) <= 120),
  constraint trips_destination_length
    check (char_length(btrim(destination)) >= 1 and char_length(destination) <= 120),
  constraint trips_dates_order check (end_date >= start_date),
  constraint trips_currency_iso4217 check (currency ~ '^[A-Z]{3}$'),
  constraint trips_budget_non_negative check (budget_cents is null or budget_cents >= 0),
  -- A capa precisa estar na pasta da própria viagem no bucket trip-covers: <trip_id>/<arquivo>.
  -- id::text é sempre minúsculo; as políticas do Storage também só aceitam hex minúsculo.
  constraint trips_cover_path_in_trip_folder
    check (
      cover_path is null
      or (char_length(cover_path) <= 512 and starts_with(cover_path, id::text || '/'))
    )
);

comment on table public.trips is 'Viagem. Valores monetários em centavos; moeda ISO 4217.';
comment on column public.trips.cover_path is 'Caminho do objeto no bucket trip-covers: <trip_id>/<arquivo>.';

create index trips_created_by_idx on public.trips (created_by);

create trigger trips_set_updated_at
  before update on public.trips
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- trip_members
-- -----------------------------------------------------------------------------
create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.trip_role not null default 'viewer',
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

comment on table public.trip_members is 'Participação de um usuário numa viagem e seu papel. Base de todas as políticas.';

create index trip_members_user_id_idx on public.trip_members (user_id);
create unique index trip_members_one_owner_per_trip
  on public.trip_members (trip_id)
  where role = 'owner';

-- -----------------------------------------------------------------------------
-- Helpers de pertencimento (schema private). SECURITY DEFINER para ler trip_members sem
-- recursão de RLS; sempre restritos ao usuário de auth.uid() (sem sessão → vazio/false).
--
-- Nas políticas, use os que devolvem conjuntos dentro de `array(select ...)`:
--   coluna = any (array(select private.my_trip_ids()))
-- O `array(select ...)` vira InitPlan (1 execução por comando) e `= any(array)` usa índice.
-- -----------------------------------------------------------------------------
create function private.my_trip_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.trip_id
  from public.trip_members m
  where m.user_id = (select auth.uid());
$$;

comment on function private.my_trip_ids() is
  'Ids das viagens de que o usuário autenticado (auth.uid()) é membro.';

create function private.my_trip_ids_with_role(p_roles public.trip_role[])
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.trip_id
  from public.trip_members m
  where m.user_id = (select auth.uid())
    and m.role = any (p_roles);
$$;

comment on function private.my_trip_ids_with_role(public.trip_role[]) is
  'Ids das viagens em que o usuário autenticado (auth.uid()) tem um dos papéis informados.';

create function private.my_co_member_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct theirs.user_id
  from public.trip_members mine
  join public.trip_members theirs on theirs.trip_id = mine.trip_id
  where mine.user_id = (select auth.uid());
$$;

comment on function private.my_co_member_ids() is
  'Ids dos usuários que dividem ao menos uma viagem com o usuário autenticado (auth.uid()).';

-- Checagens pontuais (uma viagem), para funções/RPCs futuras. Não use em políticas sobre
-- tabelas grandes: avaliam uma vez por linha.
create function private.is_trip_member(p_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = (select auth.uid())
  );
$$;

comment on function private.is_trip_member(uuid) is
  'true se o usuário autenticado (auth.uid()) é membro da viagem.';

create function private.trip_role_of(p_trip_id uuid)
returns public.trip_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.trip_members m
  where m.trip_id = p_trip_id
    and m.user_id = (select auth.uid());
$$;

comment on function private.trip_role_of(uuid) is
  'Papel do usuário autenticado (auth.uid()) na viagem, ou null se não for membro.';

-- -----------------------------------------------------------------------------
-- Criador vira owner
-- -----------------------------------------------------------------------------
create function public.handle_new_trip()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Defesa em profundidade: a política de INSERT já exige created_by = auth.uid().
  -- auth.uid() nulo = contexto de servidor (service_role/migrations).
  if v_uid is not null and new.created_by is distinct from v_uid then
    raise exception 'created_by deve ser o usuário autenticado'
      using errcode = '42501';
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (new.id, new.created_by, 'owner');

  return null;
end;
$$;

comment on function public.handle_new_trip() is
  'Trigger AFTER INSERT em trips: insere o criador como owner em trip_members.';

create trigger on_trip_created
  after insert on public.trips
  for each row execute function public.handle_new_trip();

-- -----------------------------------------------------------------------------
-- Privilégios explícitos. O Supabase concede ALL a anon/authenticated por default
-- privileges; aqui revogamos tudo e concedemos só o que as políticas cobrem (TRUNCATE,
-- que ignora RLS, REFERENCES e TRIGGER ficam de fora). A RLS continua sendo a barreira
-- principal.
-- -----------------------------------------------------------------------------
revoke all on table public.profiles, public.trips, public.trip_members from anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (display_name, avatar_url) on table public.profiles to authenticated;

grant select, delete on table public.trips to authenticated;
grant insert (title, destination, start_date, end_date, currency, budget_cents, cover_path, created_by)
  on table public.trips to authenticated;
grant update (title, destination, start_date, end_date, currency, budget_cents, cover_path)
  on table public.trips to authenticated;

grant select, delete on table public.trip_members to authenticated;
grant insert (trip_id, user_id, role) on table public.trip_members to authenticated;
grant update (role) on table public.trip_members to authenticated;

revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.handle_new_trip() from public, anon, authenticated;

revoke execute on function private.my_trip_ids() from public, anon;
revoke execute on function private.my_trip_ids_with_role(public.trip_role[]) from public, anon;
revoke execute on function private.my_co_member_ids() from public, anon;
revoke execute on function private.is_trip_member(uuid) from public, anon;
revoke execute on function private.trip_role_of(uuid) from public, anon;
grant execute on function private.my_trip_ids() to authenticated;
grant execute on function private.my_trip_ids_with_role(public.trip_role[]) to authenticated;
grant execute on function private.my_co_member_ids() to authenticated;
grant execute on function private.is_trip_member(uuid) to authenticated;
grant execute on function private.trip_role_of(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;

-- profiles --------------------------------------------------------------------
create policy profiles_select_self_or_co_member
  on public.profiles for select
  to authenticated
  using (
    id = (select auth.uid())
    or id = any (array(select private.my_co_member_ids()))
  );

create policy profiles_update_self
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Sem políticas de INSERT/DELETE: o profile nasce pelo trigger e morre com auth.users.

-- trips -----------------------------------------------------------------------
-- created_by = auth.uid() permite `insert ... returning` (supabase-js `.insert().select()`):
-- a checagem de SELECT do RETURNING roda antes do trigger AFTER que cria a linha de owner.
-- Hoje o criador é sempre owner e a linha de owner não pode ser removida via API.
-- Os dois ramos são indexáveis (trips_created_by_idx e a PK), o que permite BitmapOr.
create policy trips_select_member
  on public.trips for select
  to authenticated
  using (
    created_by = (select auth.uid())
    or id = any (array(select private.my_trip_ids()))
  );

create policy trips_insert_as_self
  on public.trips for insert
  to authenticated
  with check (created_by = (select auth.uid()));

create policy trips_update_owner_or_editor
  on public.trips for update
  to authenticated
  using (id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))))
  with check (id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

create policy trips_delete_owner
  on public.trips for delete
  to authenticated
  using (id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[]))));

-- trip_members ----------------------------------------------------------------
-- Gestão: só o owner da viagem, nunca sobre linhas de owner (nem para criar um owner)
-- e nunca sobre a própria linha. Saída: editor/viewer pode apagar a própria linha.
create policy trip_members_select_member
  on public.trip_members for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

create policy trip_members_insert_owner
  on public.trip_members for insert
  to authenticated
  with check (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and role <> 'owner'
    and user_id <> (select auth.uid())
  );

create policy trip_members_update_owner
  on public.trip_members for update
  to authenticated
  using (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and role <> 'owner'
    and user_id <> (select auth.uid())
  )
  with check (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and role <> 'owner'
    and user_id <> (select auth.uid())
  );

create policy trip_members_delete_owner
  on public.trip_members for delete
  to authenticated
  using (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and role <> 'owner'
    and user_id <> (select auth.uid())
  );

-- Membro não-owner sai da viagem. O owner não sai (a viagem ficaria sem owner);
-- transferência de posse fica para uma função futura.
create policy trip_members_delete_self_leave
  on public.trip_members for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and role <> 'owner'
  );
