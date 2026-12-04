-- =============================================================================
-- Gato a Bordo: plano anual e limite de pessoas por viagem (decidido em 03/12/2026)
--
-- Regras, quando LIGADAS:
--   * Grátis: até 6 pessoas por viagem. Se qualquer pessoa da viagem tem plano pago, até 30.
--   * Vencer ou cancelar não tira ninguém nem apaga nada: só não entra gente nova acima de 6.
--   * Viagens criadas antes de ligar ficam isentas para sempre.
--
-- NASCE DESLIGADO: billing_settings.enforced_since é nulo e nada muda para ninguém.
--   Ligar (só no lançamento):  update private.billing_settings set enforced_since = now();
--   Desligar:                  update private.billing_settings set enforced_since = null;
--
-- Decisões:
--   * O limite fica em triggers BEFORE INSERT de trip_members e trip_invites, por onde passa
--     qualquer caminho de entrada, sem reescrever as RPCs de convite.
--   * Corrida: o trigger de membros pega uma trava consultiva por viagem antes de contar; dois
--     aceites ao mesmo tempo ficam em fila. Não trava a linha de trips de propósito: o aceite já
--     segura o convite, e excluir conta trava a viagem e depois o convite (daria deadlock).
--     Ninguém mais usa essa trava consultiva, então ela não fecha ciclo.
--   * Criar convite conta também os pendentes, para o convidado não descobrir a lotação ao
--     aceitar. Quem aceita e já tem plano pago vale na conta do limite.
--   * Conta excluída que ficou na viagem (profiles.deleted_at) não ocupa vaga.
--   * Acesso e ajustes ficam no schema private, com RLS ligada, sem política e sem GRANT: o app
--     não lê nem escreve. A tela consulta a Central de cobrança, com o login da pessoa.
--   * apply_billing_notice só roda como service_role (Edge Function billing-notice, que confere a
--     assinatura da Central). Aviso com versão igual ou menor que a guardada é ignorado.
--   * O acesso é ligado ao login (auth.users): some quando a conta é excluída.
--
-- Erro novo (estável): P0001 trip_full
-- =============================================================================

create table private.billing_settings (
  -- Uma linha só.
  id boolean primary key default true check (id),
  enforced_since timestamptz,
  free_members integer not null default 6 check (free_members >= 1),
  paid_members integer not null default 30,
  check (paid_members >= free_members)
);

comment on table private.billing_settings is
  'Limites por viagem. enforced_since nulo = cobrança desligada, sem limite de pessoas.';

insert into private.billing_settings default values;

create table private.billing_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- Versão do último aviso da Central.
  version bigint not null check (version > 0),
  -- Nulo: sem acesso (nunca pagou ou foi estornado).
  access_until timestamptz,
  updated_at timestamptz not null default now()
);

comment on table private.billing_access is
  'Até quando cada pessoa tem o plano pago, segundo a Central de cobrança.';

alter table private.billing_settings enable row level security;
alter table private.billing_access enable row level security;
revoke all on table private.billing_settings from public, anon, authenticated;
revoke all on table private.billing_access from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Limite da viagem. Nulo = sem limite (desligado ou viagem isenta).
-- -----------------------------------------------------------------------------
create function private.trip_member_limit(p_trip_id uuid, p_joining uuid default null)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.enforced_since is null or t.created_at < s.enforced_since then null
    when exists (
      select 1
      from private.billing_access a
      where a.access_until > now()
        and (
          a.user_id = p_joining
          or a.user_id in (select m.user_id from public.trip_members m where m.trip_id = p_trip_id)
        )
    ) then s.paid_members
    else s.free_members
  end
  from private.billing_settings s
  cross join public.trips t
  where t.id = p_trip_id
$$;

create function private.trip_active_members(p_trip_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.trip_members m
  join public.profiles p on p.id = m.user_id
  where m.trip_id = p_trip_id and p.deleted_at is null
$$;

create function private.enforce_trip_member_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.trip_member_limit(new.trip_id) is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('tripbook:member_limit:' || new.trip_id, 0));

  -- Já é membro: não ocupa outra vaga (o ON CONFLICT de accept_trip_invite responde).
  if exists (
    select 1 from public.trip_members m
    where m.trip_id = new.trip_id and m.user_id = new.user_id
  ) then
    return new;
  end if;

  if private.trip_active_members(new.trip_id)
     >= private.trip_member_limit(new.trip_id, new.user_id) then
    raise exception using errcode = 'P0001', message = 'trip_full';
  end if;
  return new;
end;
$$;

create trigger trip_members_enforce_limit
  before insert on public.trip_members
  for each row execute function private.enforce_trip_member_limit();

create function private.enforce_trip_invite_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := private.trip_member_limit(new.trip_id);
  v_pending integer;
begin
  if v_limit is null then
    return new;
  end if;

  -- create_trip_invite já travou a viagem.
  select count(*) into v_pending
  from public.trip_invites i
  where i.trip_id = new.trip_id
    and i.accepted_at is null
    and i.revoked_at is null
    and i.expires_at > now()
    -- Convite de quem deixou de ser owner não vale mais.
    and exists (
      select 1 from public.trip_members o
      where o.trip_id = i.trip_id and o.user_id = i.created_by and o.role = 'owner'
    );

  if private.trip_active_members(new.trip_id) + v_pending >= v_limit then
    raise exception using errcode = 'P0001', message = 'trip_full';
  end if;
  return new;
end;
$$;

create trigger trip_invites_enforce_limit
  before insert on public.trip_invites
  for each row execute function private.enforce_trip_invite_limit();

-- -----------------------------------------------------------------------------
-- Aviso da Central. Devolve se mudou algo (falso: versão velha ou pessoa que não existe mais).
-- -----------------------------------------------------------------------------
create function public.apply_billing_notice(
  p_user_id uuid, p_version bigint, p_access_until timestamptz
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  insert into private.billing_access as a (user_id, version, access_until)
  values (p_user_id, p_version, p_access_until)
  on conflict (user_id) do update
    set version = excluded.version, access_until = excluded.access_until, updated_at = now()
    where excluded.version > a.version;
  return found;
exception
  when foreign_key_violation then
    return false;
end;
$$;

comment on function public.apply_billing_notice(uuid, bigint, timestamptz) is
  'Grava o acesso pago avisado pela Central. Só service_role (Edge Function billing-notice).';

revoke execute on function private.trip_member_limit(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.trip_active_members(uuid) from public, anon, authenticated;
revoke execute on function private.enforce_trip_member_limit() from public, anon, authenticated;
revoke execute on function private.enforce_trip_invite_limit() from public, anon, authenticated;
revoke execute on function public.apply_billing_notice(uuid, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.apply_billing_notice(uuid, bigint, timestamptz) to service_role;
