-- =============================================================================
-- Tripbook: roteiro da viagem (aba Roteiro)
--
-- Modelo:
--   trips 1──* itinerary_items *──0..1 trip_places (mesma viagem)
--
-- Decisões:
--   * Escrita direta pela API (sem RPC) para INSERT/UPDATE/DELETE por owner/editor, com GRANT
--     por coluna. Membros de qualquer papel leem. Viewer, não membro e anon não escrevem.
--     A reordenação de um dia inteiro é pela RPC reorder_itinerary_day.
--   * trip_id e created_by são imutáveis: sem GRANT de UPDATE (a API recebe 42501
--     "permission denied") e um trigger recusa a troca em qualquer caminho
--     (`itinerary_immutable_field`). Exceção: created_by → null pela ação ON DELETE SET NULL
--     da FK quando o perfil do autor é apagado.
--   * created_by: default auth.uid(), FK para profiles ON DELETE SET NULL. A política de
--     INSERT exige created_by = auth.uid(). Itens NÃO referenciam trip_members: remover um
--     membro (ou ele sair) não é bloqueado pelos itens que ele criou.
--   * place_id: FK composta (place_id, trip_id) → trip_places (id, trip_id), o que garante
--     lugar da mesma viagem, com ON DELETE SET NULL (place_id): apagar o lugar zera só
--     place_id (trip_id é NOT NULL e não pode ser zerado). Postgres 15+.
--   * Horários: ends_at_time só com starts_at_time. Fim menor que o início é aceito e
--     significa que termina no dia seguinte (voo noturno). '24:00' é recusado.
--   * Normalização (trigger BEFORE INSERT/UPDATE): title aparado; location_text, booking_ref
--     e notes aparados, e string vazia vira null. Aparar remove espaço, tab, CR, LF e FF.
--   * Dia dentro da viagem (`itinerary_day_out_of_trip`) no INSERT e quando day muda. Mudar as
--     datas da viagem depois NÃO apaga nem bloqueia itens que ficaram de fora (sem trigger em
--     trips); a UI mostra esses itens à parte, e eles ainda podem ser editados sem trocar de
--     dia, apagados e reordenados.
--   * Limite de 1000 itens por viagem (`too_many_itinerary_items`).
--   * position (ordem no dia, 1..1000000; sem unicidade, a UI desempata por created_at, id):
--       - INSERT sem position (default 0), com null ou com 0: vai para o fim do dia (max + 1).
--         O default 0 existe para o gen types marcar position como opcional no Insert.
--       - UPDATE com position = null ou 0: vai para o fim do dia (o atual ou o novo).
--       - UPDATE que troca day sem trocar position: vai para o fim do novo dia. Mandar a mesma
--         position antiga junto com o novo day conta como "não informada".
--       - UPDATE que troca day e informa outra position: a position informada vale.
--       - No teto (1000000), a position automática empata com o último (sem erro).
--     Para pôr um item numa posição exata de outro dia, o caminho seguro é trocar o day (vai
--     para o fim) e depois chamar reorder_itinerary_day no novo dia.
--   * Concorrência: INSERT, troca de day e position automática travam a linha da viagem com
--     FOR NO KEY UPDATE (mesmo padrão de trip_places), serializando contagem, max + 1 e a
--     reordenação. O trigger só trava/confere depois de confirmar que quem escreve é
--     owner/editor (com sessão). Não membro e viewer não travam a viagem alheia nem descobrem,
--     pelo erro, as datas ou a contagem: o trigger não opina e a RLS recusa.
--   * Ordem de travas (evita 40P01): itens → trips. O UPDATE de um item trava a linha e só
--     depois o trigger pede trips; a RPC trava os itens do dia (por id) e só depois trips.
--     INSERT trava só trips (a linha nova não é disputada). DELETE de item não trava trips.
--     Apagar um lugar trava o lugar e depois os itens (SET NULL); o trigger desses itens não
--     trava trips (dia e position não mudam). trip_places_before_write trava o lugar e depois
--     trips, sem tocar em itens; a FK do item pede só KEY SHARE no lugar, que não conflita
--     com o NO KEY UPDATE de um UPDATE de lugar.
--     Riscos residuais aceitos (40P01 raro; o Postgres aborta uma das transações e a UI
--     recarrega e tenta de novo):
--       - apagar a viagem durante uma edição ou reordenação: o DELETE trava trips e depois os
--         itens (cascata), o inverso da ordem acima;
--       - apagar um lugar enquanto um item é ligado a ele: o item trava a linha e pede KEY
--         SHARE no lugar; o DELETE trava o lugar e depois os itens (SET NULL). Deadlock
--         clássico de FK, inerente;
--       - UPDATE de várias linhas num só comando que troca dia/position automática: trava o
--         1º item, trips e depois o 2º item. O frontend edita um item por vez (where id = …).
--   * Sem Realtime nesta etapa.
--
-- Erros (message estável):
--   P0001 itinerary_day_out_of_trip  day fora de trips.start_date..end_date (INSERT/troca de day)
--   P0001 too_many_itinerary_items   viagem já tem 1000 itens (INSERT)
--   P0001 itinerary_reorder_mismatch p_item_ids ≠ conjunto exato dos itens do dia (RPC)
--   42501 not_authenticated          RPC sem sessão
--   42501 not_allowed                RPC por viewer, não membro ou viagem inexistente
--   42501 itinerary_immutable_field  troca de trip_id/created_by fora da API (a API recebe
--                                    antes 42501 "permission denied" pelo GRANT de coluna)
--   23503 itinerary_items_place_fkey place_id inexistente ou de outra viagem
--   23514 checks: itinerary_items_title_length, itinerary_items_kind_valid,
--         itinerary_items_ends_requires_starts, itinerary_items_time_range,
--         itinerary_items_location_text_length, itinerary_items_booking_ref_length,
--         itinerary_items_notes_length, itinerary_items_position_range
-- =============================================================================

-- -----------------------------------------------------------------------------
-- itinerary_items
-- -----------------------------------------------------------------------------
create table public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day date not null,
  starts_at_time time,
  ends_at_time time,
  title text not null,
  kind text not null default 'activity',
  place_id uuid,
  location_text text,
  booking_ref text,
  notes text,
  -- 0 (default) e null = automático: o trigger troca pelo fim do dia. Nunca fica gravado.
  position integer not null default 0,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint itinerary_items_place_fkey
    foreign key (place_id, trip_id) references public.trip_places (id, trip_id)
    on delete set null (place_id),
  constraint itinerary_items_title_length
    check (char_length(btrim(title)) >= 1 and char_length(title) <= 120),
  constraint itinerary_items_kind_valid
    check (kind in ('activity', 'meal', 'transport', 'lodging', 'other')),
  constraint itinerary_items_ends_requires_starts
    check (ends_at_time is null or starts_at_time is not null),
  constraint itinerary_items_time_range
    check ((starts_at_time is null or starts_at_time < '24:00'::time)
       and (ends_at_time is null or ends_at_time < '24:00'::time)),
  constraint itinerary_items_location_text_length
    check (location_text is null or char_length(location_text) <= 300),
  constraint itinerary_items_booking_ref_length
    check (booking_ref is null or char_length(booking_ref) <= 120),
  constraint itinerary_items_notes_length
    check (notes is null or char_length(notes) <= 2000),
  constraint itinerary_items_position_range
    check (position between 1 and 1000000)
);

comment on table public.itinerary_items is
  'Item do roteiro (atividade, refeição, transporte, hospedagem). Membros leem; owner/editor escrevem.';
comment on column public.itinerary_items.day is
  'Dia do item; dentro das datas da viagem ao criar ou trocar de dia (itinerary_day_out_of_trip).';
comment on column public.itinerary_items.ends_at_time is
  'Só com starts_at_time. Menor que o início = termina no dia seguinte.';
comment on column public.itinerary_items.place_id is
  'Lugar salvo da mesma viagem (FK composta); null quando o lugar é apagado.';
comment on column public.itinerary_items.location_text is
  'Endereço livre, quando não há lugar salvo.';
comment on column public.itinerary_items.booking_ref is
  'Código da reserva, localizador do voo e afins.';
comment on column public.itinerary_items.position is
  'Ordem dentro do dia (1 = primeiro). Omitido, null ou 0: fim do dia.';
comment on column public.itinerary_items.created_by is
  'Quem cadastrou (auth.uid(), imutável); null se a conta foi apagada.';

-- Listagem por viagem/dia/ordem, max + 1 do dia e FK trip_id.
create index itinerary_items_trip_day_position_idx
  on public.itinerary_items (trip_id, day, position);
-- Ação ON DELETE SET NULL ao apagar um lugar.
create index itinerary_items_place_id_idx on public.itinerary_items (place_id, trip_id)
  where place_id is not null;
create index itinerary_items_created_by_idx on public.itinerary_items (created_by)
  where created_by is not null;

-- -----------------------------------------------------------------------------
-- Trigger: normalização, imutabilidade, dia dentro da viagem, limite e posição
--
-- SECURITY DEFINER: precisa contar todas as linhas da viagem (não só as visíveis), ler as
-- datas e travar a linha de trips. Só faz isso para owner/editor com sessão; sem sessão
-- (servidor, migrations) também confere, porque não há RLS para recusar depois.
-- -----------------------------------------------------------------------------
create function public.itinerary_items_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws text := E' \t\r\n\f';
  v_start date;
  v_end date;
  v_day_changed boolean := true;
  v_auto_position boolean;
begin
  -- Imutabilidade (vale para qualquer caminho).
  if tg_op = 'UPDATE' then
    if new.trip_id is distinct from old.trip_id then
      raise exception using errcode = '42501', message = 'itinerary_immutable_field';
    end if;
    if new.created_by is distinct from old.created_by
      and not (
        -- ON DELETE SET NULL da FK: o perfil do autor já foi apagado.
        new.created_by is null
        and not exists (select 1 from public.profiles p where p.id = old.created_by)
      ) then
      raise exception using errcode = '42501', message = 'itinerary_immutable_field';
    end if;
  end if;

  -- Normalização.
  new.title := btrim(new.title, v_ws);
  new.location_text := nullif(btrim(new.location_text, v_ws), '');
  new.booking_ref := nullif(btrim(new.booking_ref, v_ws), '');
  new.notes := nullif(btrim(new.notes, v_ws), '');

  v_auto_position := new.position is null or new.position = 0;
  if tg_op = 'UPDATE' then
    v_day_changed := new.day is distinct from old.day;
    if v_day_changed and new.position is not distinct from old.position then
      v_auto_position := true;
    end if;
  end if;

  -- Nada a conferir: UPDATE sem troca de dia e com position definida.
  if not v_day_changed and not v_auto_position then
    return new;
  end if;

  -- Com sessão: quem não é owner/editor da viagem não trava nem descobre nada; a RLS recusa.
  if v_uid is not null and not exists (
    select 1
    from public.trip_members m
    where m.trip_id = new.trip_id
      and m.user_id = v_uid
      and m.role in ('owner', 'editor')
  ) then
    return new;
  end if;

  -- Serializa escritas concorrentes na mesma viagem (viagem inexistente: a FK recusa).
  select t.start_date, t.end_date into v_start, v_end
  from public.trips t
  where t.id = new.trip_id
  for no key update;

  if not found then
    return new;
  end if;

  if v_day_changed and (new.day < v_start or new.day > v_end) then
    raise exception using errcode = 'P0001', message = 'itinerary_day_out_of_trip';
  end if;

  if tg_op = 'INSERT' and (
    select count(*) from public.itinerary_items i where i.trip_id = new.trip_id
  ) >= 1000 then
    raise exception using errcode = 'P0001', message = 'too_many_itinerary_items';
  end if;

  if v_auto_position then
    -- least(): no teto (1000000) o item empata com o último em vez de violar o check.
    new.position := least(coalesce((
      select max(i.position)
      from public.itinerary_items i
      where i.trip_id = new.trip_id
        and i.day = new.day
        and i.id <> new.id
    ), 0) + 1, 1000000);
  end if;

  return new;
end;
$$;

comment on function public.itinerary_items_before_write() is
  'Trigger BEFORE INSERT/UPDATE em itinerary_items: normaliza textos, trip_id/created_by imutáveis (itinerary_immutable_field), dia dentro da viagem (itinerary_day_out_of_trip), até 1000 por viagem (too_many_itinerary_items) e position automática no fim do dia.';

create trigger itinerary_items_before_write
  before insert or update on public.itinerary_items
  for each row execute function public.itinerary_items_before_write();

create trigger itinerary_items_set_updated_at
  before update on public.itinerary_items
  for each row execute function public.set_updated_at();

revoke execute on function public.itinerary_items_before_write() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
revoke all on table public.itinerary_items from anon, authenticated;

grant select, delete on table public.itinerary_items to authenticated;
grant insert (trip_id, day, starts_at_time, ends_at_time, title, kind, place_id, location_text,
              booking_ref, notes, position, created_by)
  on table public.itinerary_items to authenticated;
grant update (day, starts_at_time, ends_at_time, title, kind, place_id, location_text,
              booking_ref, notes, position)
  on table public.itinerary_items to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.itinerary_items enable row level security;

create policy itinerary_items_select_member
  on public.itinerary_items for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

create policy itinerary_items_insert_owner_or_editor
  on public.itinerary_items for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
  );

create policy itinerary_items_update_owner_or_editor
  on public.itinerary_items for update
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))))
  with check (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

create policy itinerary_items_delete_owner_or_editor
  on public.itinerary_items for delete
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

-- -----------------------------------------------------------------------------
-- RPC: reordenar um dia inteiro
-- -----------------------------------------------------------------------------
create function public.reorder_itinerary_day(p_trip_id uuid, p_day date, p_item_ids uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_locked uuid[];
  v_current uuid[];
begin
  if v_uid is null then
    raise exception using errcode = '42501', message = 'not_authenticated';
  end if;

  -- 1) Permissão SEM lock: viewer, não membro e viagem inexistente recebem o mesmo erro e não
  --    travam nada (não revela a viagem nem mede contenção).
  if not exists (
    select 1
    from public.trip_members m
    where m.trip_id = p_trip_id
      and m.user_id = v_uid
      and m.role in ('owner', 'editor')
  ) then
    raise exception using errcode = '42501', message = 'not_allowed';
  end if;

  -- 2) Ordem de travas: ITENS DO DIA (por id) e DEPOIS a viagem, a mesma ordem do UPDATE de
  --    item (linha do item, depois trips no trigger). A ordem inversa formava ciclo com um
  --    UPDATE que troca o dia ou pede position automática (40P01).
  select coalesce(array_agg(s.id order by s.id), '{}'::uuid[]) into v_locked
  from (
    select i.id
    from public.itinerary_items i
    where i.trip_id = p_trip_id
      and i.day = p_day
    order by i.id
    for update
  ) s;

  --    Trava a viagem: serializa com INSERT, troca de dia e position automática (trigger).
  perform 1 from public.trips t where t.id = p_trip_id for no key update;
  if not found then
    raise exception using errcode = '42501', message = 'not_allowed';
  end if;

  -- 3) Rechecagem do papel depois da trava, com FOR SHARE na própria linha de trip_members
  --    (o papel vale até o commit; FOR KEY SHARE não conflitaria com UPDATE de role).
  perform 1
  from public.trip_members m
  where m.trip_id = p_trip_id
    and m.user_id = v_uid
    and m.role in ('owner', 'editor')
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'not_allowed';
  end if;

  -- 4) p_item_ids precisa ser exatamente o conjunto de itens do dia (sem faltar, sobrar,
  --    repetir nem null). Lista desatualizada é recusada.
  --    O conjunto atual (relido depois das travas) também precisa ser o conjunto travado no
  --    passo 2: um item que entrou no dia entre as duas travas não está travado, e travá-lo
  --    agora (depois de trips) inverteria a ordem. Nesse caso a lista está desatualizada.
  select coalesce(array_agg(i.id order by i.id), '{}'::uuid[]) into v_current
  from public.itinerary_items i
  where i.trip_id = p_trip_id
    and i.day = p_day;

  if p_item_ids is null
    or p_day is null
    or v_current is distinct from v_locked
    or array_position(p_item_ids, null) is not null
    or cardinality(p_item_ids) <> (select count(distinct x) from unnest(p_item_ids) x)
    or v_current
       is distinct from
       coalesce((select array_agg(x order by x) from unnest(p_item_ids) x), '{}'::uuid[])
  then
    raise exception using errcode = 'P0001', message = 'itinerary_reorder_mismatch';
  end if;

  -- 5) Regrava 1..n (só as linhas que mudam).
  update public.itinerary_items i
     set position = o.ord::integer
    from unnest(p_item_ids) with ordinality as o (item_id, ord)
   where i.id = o.item_id
     and i.trip_id = p_trip_id
     and i.day = p_day
     and i.position is distinct from o.ord::integer;
end;
$$;

comment on function public.reorder_itinerary_day(uuid, date, uuid[]) is
  'Owner/editor regrava position = 1..n dos itens de um dia, na ordem de p_item_ids (que deve ser exatamente o conjunto de itens do dia: itinerary_reorder_mismatch).';

revoke execute on function public.reorder_itinerary_day(uuid, date, uuid[]) from public, anon;
grant execute on function public.reorder_itinerary_day(uuid, date, uuid[]) to authenticated;
