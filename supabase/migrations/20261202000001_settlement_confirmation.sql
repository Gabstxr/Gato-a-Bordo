-- =============================================================================
-- Tripbook: confirmação de acerto pelo recebedor
--
-- Antes: qualquer membro podia registrar "paguei X a Y" e o acerto entrava no saldo na hora
-- (risco aceito no CLAUDE.md). Agora o acerto nasce PENDENTE, a menos que quem registra
-- seja o próprio recebedor. Decisão de produto: acerto pendente NÃO entra no saldo (o
-- motor do cliente filtra por confirmed_at is not null); o banco só guarda o estado.
--
-- Contrato (o frontend depende dele):
--   * settlements.confirmed_at timestamptz null, settlements.confirmed_by uuid null
--     (FK profiles, ON DELETE RESTRICT, como to_user_id). CHECK: os dois nulos ou os dois
--     preenchidos.
--   * Backfill: toda linha existente fica confirmada (confirmed_at = created_at,
--     confirmed_by = to_user_id). Nenhum saldo muda.
--   * INSERT: trigger BEFORE INSERT define confirmed_*: auth.uid() = to_user_id →
--     confirmado agora por ele; senão (pagador, owner/editor, servidor sem sessão) → nulos.
--     O que o cliente mandar é ignorado; além disso, não há GRANT de INSERT/UPDATE nessas
--     colunas (mandar confirmed_* dá 42501 permission denied).
--   * RPC public.confirm_settlement(p_settlement_id uuid) returns void (SECURITY DEFINER,
--     só authenticated). Pode confirmar:
--       - o to_user_id, se ainda for membro;
--       - o owner da viagem, se o to_user_id não for mais membro e o owner não for o
--         pagador (from_user_id) do acerto (ninguém confirma o próprio pagamento).
--     Hoje o segundo caso não acontece pela API: a FK composta settlements_to_member_fkey e
--     o trigger member_has_finance impedem remover quem tem acertos. A regra fica pronta
--     para quando a saída de membro com histórico for permitida. Pendência latente: nesse
--     cenário o motor do cliente recusa o acerto confirmado (settlement_not_member), porque
--     o recebedor não está na lista de membros.
--   * Erros (message estável):
--       42501 not_authenticated              sem sessão
--       P0001 settlement_not_found           acerto inexistente, de viagem alheia ou que o
--                                            chamador deixou de ver (não vaza existência)
--       42501 not_settlement_recipient       membro que não pode confirmar este acerto
--       P0001 settlement_already_confirmed   já confirmado
--   * "Não recebi" = apagar o acerto PENDENTE. A confirmação é definitiva: a política de
--     DELETE (settlements_delete_owner_editor_creator_or_receiver, recriada aqui) passa a ser
--       - owner/editor: apagam qualquer acerto, pendente ou confirmado (correção de erro),
--         inclusive o de um recebedor que não seja mais membro;
--       - recebedor membro e quem criou (membro): só enquanto confirmed_at is null.
--     Acertos antigos ficaram confirmados no backfill, então recebedor e criador deixam de
--     poder apagá-los; só owner/editor apagam.
--   * Realtime: a RPC faz UPDATE em settlements, coberto pelo trigger settlements_realtime_update
--     (20261201000001): aviso {table: "settlements", op: "UPDATE"} no tópico trip:<id>.
--   * Limites too_many_settlements / too_many_settlements_by_user inalterados; pendentes
--     contam no limite (são linhas de settlements como as outras).
--
-- Ordem de travas em confirm_settlement: trips (FOR KEY SHARE) → settlements (FOR UPDATE)
-- → trip_members (FOR SHARE, linha do chamador). É a ordem de DELETE de trips (a viagem e
-- depois os acertos em cascata), então confirmar não forma ciclo com apagar a viagem. As
-- demais travas de trips no projeto são FOR NO KEY UPDATE (limites, moeda), compatíveis
-- com FOR KEY SHARE. Não há outro caminho de UPDATE em settlements (sem GRANT de UPDATE).
-- Antes de qualquer trava, a permissão é conferida sem lock: não membro e terceiro não
-- travam nada.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Colunas e backfill
-- -----------------------------------------------------------------------------
alter table public.settlements
  add column confirmed_at timestamptz,
  add column confirmed_by uuid references public.profiles (id) on delete restrict;

update public.settlements s
   set confirmed_at = s.created_at,
       confirmed_by = s.to_user_id
 where s.confirmed_at is null;

alter table public.settlements
  add constraint settlements_confirmation_pair check ((confirmed_at is null) = (confirmed_by is null));

comment on column public.settlements.confirmed_at is
  'Quando o recebedor (ou o owner, se o recebedor saiu) confirmou. Nulo = pendente; pendente não entra no saldo.';
comment on column public.settlements.confirmed_by is
  'Quem confirmou. Preenchido junto com confirmed_at (settlements_confirmation_pair).';
comment on table public.settlements is
  'Acerto: from_user_id pagou amount_cents a to_user_id. Só entra no saldo depois de confirmado (confirmed_at).';

create index settlements_confirmed_by_idx
  on public.settlements (confirmed_by) where confirmed_by is not null;
create index settlements_trip_pending_idx
  on public.settlements (trip_id) where confirmed_at is null;

-- -----------------------------------------------------------------------------
-- INSERT: confirmação definida pelo servidor
-- -----------------------------------------------------------------------------
create function public.settlements_set_confirmation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null and v_uid = new.to_user_id then
    new.confirmed_at := now();
    new.confirmed_by := v_uid;
  else
    new.confirmed_at := null;
    new.confirmed_by := null;
  end if;
  return new;
end;
$$;

comment on function public.settlements_set_confirmation() is
  'Trigger BEFORE INSERT em settlements: confirmado na hora se quem registra é o recebedor; senão pendente. Ignora confirmed_* do cliente.';

create trigger settlements_set_confirmation
  before insert on public.settlements
  for each row execute function public.settlements_set_confirmation();

revoke execute on function public.settlements_set_confirmation() from public, anon, authenticated;

-- Defesa explícita: as colunas novas não entram nos GRANTs por coluna de INSERT (o GRANT de
-- 20261125000001 lista as colunas) e não há UPDATE em settlements. Os revokes abaixo só
-- documentam e protegem contra um GRANT de tabela inteira no futuro.
revoke insert (confirmed_at, confirmed_by), update (confirmed_at, confirmed_by)
  on table public.settlements from anon, authenticated;

-- -----------------------------------------------------------------------------
-- DELETE: confirmação definitiva (recebedor e criador só apagam pendente)
-- Drop + create na mesma transação da migration: não há janela sem política.
-- -----------------------------------------------------------------------------
drop policy settlements_delete_owner_editor_creator_or_receiver on public.settlements;

create policy settlements_delete_owner_editor_creator_or_receiver
  on public.settlements for delete
  to authenticated
  using (
    trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
    or (
      confirmed_at is null
      and (created_by = (select auth.uid()) or to_user_id = (select auth.uid()))
      and trip_id = any (array(select private.my_trip_ids()))
    )
  );

-- -----------------------------------------------------------------------------
-- RPC confirm_settlement
-- -----------------------------------------------------------------------------
create function public.confirm_settlement(p_settlement_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_trip_id uuid;
  v_to uuid;
  v_from uuid;
  v_role public.trip_role;
  v_confirmed_at timestamptz;
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- 1) Pertencimento e permissão SEM lock. Inexistente e viagem alheia: mesmo erro.
  select s.trip_id, s.to_user_id, s.from_user_id, m.role into v_trip_id, v_to, v_from, v_role
  from public.settlements s
  join public.trip_members m
    on m.trip_id = s.trip_id
   and m.user_id = v_uid
  where s.id = p_settlement_id;

  if not found then
    raise exception using errcode = 'P0001', message = 'settlement_not_found';
  end if;

  if not (
    v_to = v_uid
    or (
      v_role = 'owner'
      and v_from <> v_uid
      and not exists (
        select 1 from public.trip_members r
        where r.trip_id = v_trip_id and r.user_id = v_to
      )
    )
  ) then
    raise exception using errcode = '42501', message = 'not_settlement_recipient';
  end if;

  -- 2) Travas: trips → settlements → trip_members (ver cabeçalho).
  perform 1 from public.trips t where t.id = v_trip_id for key share;
  if not found then
    raise exception using errcode = 'P0001', message = 'settlement_not_found';
  end if;

  select s.to_user_id, s.from_user_id, s.confirmed_at into v_to, v_from, v_confirmed_at
  from public.settlements s
  where s.id = p_settlement_id
    and s.trip_id = v_trip_id
  for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'settlement_not_found';
  end if;

  -- 3) Rechecagem depois das travas: o chamador continua membro (linha travada até o commit).
  select m.role into v_role
  from public.trip_members m
  where m.trip_id = v_trip_id
    and m.user_id = v_uid
  for share;
  if not found then
    raise exception using errcode = 'P0001', message = 'settlement_not_found';
  end if;

  if not (
    v_to = v_uid
    or (
      v_role = 'owner'
      and v_from <> v_uid
      and not exists (
        select 1 from public.trip_members r
        where r.trip_id = v_trip_id and r.user_id = v_to
      )
    )
  ) then
    raise exception using errcode = '42501', message = 'not_settlement_recipient';
  end if;

  if v_confirmed_at is not null then
    raise exception using errcode = 'P0001', message = 'settlement_already_confirmed';
  end if;

  update public.settlements s
     set confirmed_at = now(),
         confirmed_by = v_uid
   where s.id = p_settlement_id;
end;
$$;

comment on function public.confirm_settlement(uuid) is
  'Recebedor membro (ou o owner que não é o pagador, se o recebedor não é mais membro) confirma um acerto pendente. Erros: not_authenticated, settlement_not_found, not_settlement_recipient, settlement_already_confirmed.';

revoke execute on function public.confirm_settlement(uuid) from public, anon;
grant execute on function public.confirm_settlement(uuid) to authenticated;
