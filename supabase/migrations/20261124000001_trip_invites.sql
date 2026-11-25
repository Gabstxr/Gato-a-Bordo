-- =============================================================================
-- Tripbook: convites por link (trip_invites) e fim da adição direta de membros
--
-- Fluxo:
--   1. O owner chama public.create_trip_invite(trip, 'editor'|'viewer') e recebe o token
--      em texto puro UMA única vez. O banco guarda só sha256(token) em hex.
--   2. O convidado abre o link; o app chama public.get_trip_invite(token) para mostrar a
--      viagem, quem convidou e o status (valid | expired | revoked | used).
--   3. O convidado chama public.accept_trip_invite(token): vira membro com o papel do
--      convite e o convite é consumido (uso único).
--
-- A partir desta migration, só se entra numa viagem criando-a (trigger handle_new_trip)
-- ou aceitando um convite. A política trip_members_insert_owner e o GRANT de INSERT em
-- trip_members para authenticated são removidos.
--
-- Decisões:
--   * Token: dois gen_random_uuid() (v4, 122 bits aleatórios cada) sem hífens = 64 hex,
--     244 bits de entropia. Só funções nativas (gen_random_uuid, sha256): não depende de
--     pgcrypto.
--   * token_hash não é legível pela API: authenticated recebe SELECT por coluna, sem
--     token_hash. Consequência: `select *` / supabase-js `.select()` sem lista de colunas
--     falha com "permission denied"; o frontend deve listar as colunas.
--   * Revogação: única escrita direta permitida, só na coluna revoked_at, só pelo owner e só
--     de convite pendente (não aceito e não revogado). Um trigger fixa revoked_at = now().
--   * accept_trip_invite com usuário que JÁ é membro: erro `already_member`, sem alterar o
--     papel e sem consumir o convite. Isso cobre o owner tentando aceitar convite da própria
--     viagem. O app deve consultar get_trip_invite (campo already_member) antes de aceitar.
--   * Corrida: o aceite trava a linha do convite (SELECT ... FOR UPDATE). Em READ COMMITTED,
--     a segunda transação espera a primeira e relê a versão já aceita → `invite_used`. O
--     UPDATE final ainda exige `accepted_at is null and revoked_at is null` (defesa extra).
--   * accepted_by é ON DELETE SET NULL (excluir a conta do convidado não pode falhar nem
--     apagar o histórico). Por isso o CHECK é "accepted_by exige accepted_at", e não a
--     equivalência estrita: um convite aceito por conta excluída fica com accepted_at e
--     accepted_by nulo, e continua "used".
--   * created_by é ON DELETE CASCADE: o convite só vale pela autoridade de quem o criou.
--     Pelo mesmo motivo, se quem criou deixar de ser owner da viagem, o convite passa a
--     valer como revogado (status 'revoked' / erro invite_revoked).
--   * Limite: no máximo 50 convites pendentes (não aceitos, não revogados, não expirados)
--     por viagem → too_many_pending_invites.
--   * get_trip_invite é VOLATILE para o PostgREST só aceitar POST (token fora de URLs) e
--     só devolve dados da viagem se o convite for válido ou o usuário já for membro.
--
-- Erros (mensagem estável para o frontend traduzir):
--   42501 not_authenticated | not_trip_owner
--   22023 invalid_invite_role
--   P0001 invite_not_found | invite_expired | invite_revoked | invite_used | already_member
--         | too_many_pending_invites
-- =============================================================================

-- -----------------------------------------------------------------------------
-- trip_invites
-- -----------------------------------------------------------------------------
create table public.trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  role public.trip_role not null,
  token_hash text not null,
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  constraint trip_invites_role_not_owner check (role in ('editor', 'viewer')),
  constraint trip_invites_token_hash_sha256_hex check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint trip_invites_token_hash_key unique (token_hash),
  constraint trip_invites_expires_after_created check (expires_at > created_at),
  constraint trip_invites_not_accepted_and_revoked
    check (accepted_at is null or revoked_at is null),
  constraint trip_invites_accepted_by_requires_accepted_at
    check (accepted_by is null or accepted_at is not null)
);

comment on table public.trip_invites is
  'Convite por link para uma viagem (uso único, expira em 7 dias). Guarda só o hash do token.';
comment on column public.trip_invites.token_hash is
  'sha256(token) em hex. Nunca exposto pela API (sem GRANT de SELECT nesta coluna).';
comment on column public.trip_invites.accepted_by is
  'Quem aceitou. Fica nulo se a conta for excluída; accepted_at continua marcando o uso.';

create index trip_invites_trip_id_idx on public.trip_invites (trip_id);
-- Contagem de pendentes no limite de create_trip_invite.
create index trip_invites_pending_by_trip_idx on public.trip_invites (trip_id, expires_at)
  where accepted_at is null and revoked_at is null;
create index trip_invites_created_by_idx on public.trip_invites (created_by);
create index trip_invites_accepted_by_idx on public.trip_invites (accepted_by)
  where accepted_by is not null;

-- Revogação sempre com o horário do servidor (o cliente só sinaliza a intenção).
create function public.trip_invites_set_revoked_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revoked_at is null and new.revoked_at is not null then
    new.revoked_at := now();
  end if;
  return new;
end;
$$;

comment on function public.trip_invites_set_revoked_at() is
  'Trigger BEFORE UPDATE em trip_invites: fixa revoked_at = now() na revogação.';

create trigger trip_invites_set_revoked_at
  before update of revoked_at on public.trip_invites
  for each row execute function public.trip_invites_set_revoked_at();

-- -----------------------------------------------------------------------------
-- Privilégios: sem INSERT/DELETE pela API; leitura sem token_hash; update só de revoked_at.
-- -----------------------------------------------------------------------------
revoke all on table public.trip_invites from anon, authenticated;

grant select (id, trip_id, role, created_by, created_at, expires_at, accepted_at, accepted_by, revoked_at)
  on table public.trip_invites to authenticated;
grant update (revoked_at) on table public.trip_invites to authenticated;

revoke execute on function public.trip_invites_set_revoked_at() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.trip_invites enable row level security;

create policy trip_invites_select_owner
  on public.trip_invites for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[]))));

-- USING: só convites pendentes (impede "desrevogar" e revogar convite já aceito).
-- WITH CHECK: o resultado precisa estar revogado (impede update que não revoga).
create policy trip_invites_update_owner_revoke
  on public.trip_invites for update
  to authenticated
  using (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and accepted_at is null
    and revoked_at is null
  )
  with check (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
    and accepted_at is null
    and revoked_at is not null
  );

-- Sem políticas de INSERT/DELETE: criação via create_trip_invite; o convite some com a viagem.

-- -----------------------------------------------------------------------------
-- trip_members: fim da adição direta
-- -----------------------------------------------------------------------------
drop policy trip_members_insert_owner on public.trip_members;
revoke insert on table public.trip_members from authenticated;
revoke insert (trip_id, user_id, role) on table public.trip_members from authenticated;

-- -----------------------------------------------------------------------------
-- RPCs
-- -----------------------------------------------------------------------------
create function public.create_trip_invite(p_trip_id uuid, p_role public.trip_role)
returns table (invite_id uuid, token text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- Não membro e membro sem papel de owner recebem o mesmo erro (não revela a viagem).
  if not exists (
    select 1
    from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = v_uid
      and m.role = 'owner'
  ) then
    raise exception using errcode = '42501', message = 'not_trip_owner';
  end if;

  if p_role is null or p_role not in ('editor', 'viewer') then
    raise exception using errcode = '22023', message = 'invalid_invite_role';
  end if;

  -- Limite de convites pendentes por viagem. FOR NO KEY UPDATE na viagem serializa criações
  -- concorrentes (sem bloquear inserts em tabelas filhas, que só pedem KEY SHARE).
  perform 1 from public.trips t where t.id = p_trip_id for no key update;
  if (
    select count(*)
    from public.trip_invites i
    where i.trip_id = p_trip_id
      and i.accepted_at is null
      and i.revoked_at is null
      and i.expires_at > now()
  ) >= 50 then
    raise exception using errcode = 'P0001', message = 'too_many_pending_invites';
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');

  insert into public.trip_invites as i (trip_id, role, token_hash, created_by)
  values (p_trip_id, p_role, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_uid)
  returning i.id, i.expires_at into invite_id, expires_at;

  token := v_token;
  return next;
end;
$$;

comment on function public.create_trip_invite(uuid, public.trip_role) is
  'Owner cria convite (editor/viewer). Devolve o token em texto puro uma única vez.';

create function public.get_trip_invite(p_token text)
returns table (
  trip_id uuid,
  trip_title text,
  trip_destination text,
  start_date date,
  end_date date,
  role public.trip_role,
  invited_by_name text,
  status text,
  already_member boolean
)
-- VOLATILE de propósito (a função só lê): o PostgREST aceita GET para funções STABLE/IMMUTABLE,
-- o que colocaria o token na query string, sujeita a logs de proxy/CDN e ao histórico. Como
-- VOLATILE, a chamada só é aceita via POST, com o token no corpo.
--
-- Dados da viagem (trip_id, título, destino, datas, quem convidou) só saem quando o convite
-- está válido ou quando o usuário já é membro. Link vazado de convite usado/revogado/expirado
-- não revela a viagem: devolve só status, role e already_member.
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- Formato inválido ou token inexistente: zero linhas, sem distinção.
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  return query
    with found as (
      select
        i.trip_id as f_trip_id,
        i.role as f_role,
        i.created_by as f_created_by,
        case
          when i.accepted_at is not null then 'used'
          -- Quem criou o convite já não é owner da viagem: o convite perdeu a validade.
          when i.revoked_at is not null
            or not exists (
              select 1
              from public.trip_members o
              where o.trip_id = i.trip_id
                and o.user_id = i.created_by
                and o.role = 'owner'
            ) then 'revoked'
          when i.expires_at <= now() then 'expired'
          else 'valid'
        end as f_status,
        exists (
          select 1
          from public.trip_members m
          where m.trip_id = i.trip_id
            and m.user_id = v_uid
        ) as f_member
      from public.trip_invites i
      where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    )
    select
      case when f.f_status = 'valid' or f.f_member then t.id end,
      case when f.f_status = 'valid' or f.f_member then t.title end,
      case when f.f_status = 'valid' or f.f_member then t.destination end,
      case when f.f_status = 'valid' or f.f_member then t.start_date end,
      case when f.f_status = 'valid' or f.f_member then t.end_date end,
      f.f_role,
      case when f.f_status = 'valid' or f.f_member then p.display_name end,
      f.f_status,
      f.f_member
    from found f
    join public.trips t on t.id = f.f_trip_id
    left join public.profiles p on p.id = f.f_created_by;
end;
$$;

comment on function public.get_trip_invite(text) is
  'Prévia do convite pelo token (chamar via POST). Dados da viagem só se válido ou já membro; token inexistente: 0 linhas.';

create function public.accept_trip_invite(p_token text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_invite record;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'P0001', message = 'invite_not_found';
  end if;

  -- Trava o convite: aceites concorrentes do mesmo token ficam em fila e o segundo relê a
  -- linha já aceita.
  select i.id, i.trip_id, i.role, i.created_by, i.expires_at, i.accepted_at, i.revoked_at
    into v_invite
  from public.trip_invites i
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'invite_not_found';
  end if;

  -- Já membro (inclui o owner da viagem): não muda o papel e não consome o convite.
  if exists (
    select 1
    from public.trip_members m
    where m.trip_id = v_invite.trip_id
      and m.user_id = v_uid
  ) then
    raise exception using errcode = 'P0001', message = 'already_member';
  end if;

  if v_invite.accepted_at is not null then
    raise exception using errcode = 'P0001', message = 'invite_used';
  end if;
  -- Convite só vale enquanto quem o criou ainda é owner da viagem (posse transferida ou
  -- criador removido equivale a revogação).
  if v_invite.revoked_at is not null
    or not exists (
      select 1
      from public.trip_members o
      where o.trip_id = v_invite.trip_id
        and o.user_id = v_invite.created_by
        and o.role = 'owner'
    ) then
    raise exception using errcode = 'P0001', message = 'invite_revoked';
  end if;
  if v_invite.expires_at <= now() then
    raise exception using errcode = 'P0001', message = 'invite_expired';
  end if;

  -- ON CONFLICT cobre o mesmo usuário aceitando dois convites da viagem ao mesmo tempo.
  insert into public.trip_members (trip_id, user_id, role)
  values (v_invite.trip_id, v_uid, v_invite.role)
  on conflict (trip_id, user_id) do nothing;

  if not found then
    raise exception using errcode = 'P0001', message = 'already_member';
  end if;

  update public.trip_invites i
     set accepted_at = now(),
         accepted_by = v_uid
   where i.id = v_invite.id
     and i.accepted_at is null
     and i.revoked_at is null;

  if not found then
    -- Inalcançável com o FOR UPDATE acima; o raise desfaz o insert em trip_members.
    raise exception using errcode = 'P0001', message = 'invite_used';
  end if;

  return v_invite.trip_id;
end;
$$;

comment on function public.accept_trip_invite(text) is
  'Aceita o convite (uso único) e torna o usuário membro com o papel do convite. Devolve o trip_id.';

revoke execute on function public.create_trip_invite(uuid, public.trip_role) from public, anon;
revoke execute on function public.get_trip_invite(text) from public, anon;
revoke execute on function public.accept_trip_invite(text) from public, anon;
grant execute on function public.create_trip_invite(uuid, public.trip_role) to authenticated;
grant execute on function public.get_trip_invite(text) to authenticated;
grant execute on function public.accept_trip_invite(text) to authenticated;
