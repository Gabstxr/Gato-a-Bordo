-- =============================================================================
-- Tripbook: lugares da viagem (aba Lugares)
--
-- Modelo:
--   trips 1──* trip_places (endereços que o grupo quer conhecer)
--
-- Decisões:
--   * Escrita direta pela API (sem RPC): INSERT/UPDATE/DELETE por owner/editor, com GRANT por
--     coluna. Membros de qualquer papel leem. Viewer, não membro e anon não escrevem.
--   * trip_id e created_by são imutáveis: não têm GRANT de UPDATE (a API recebe 42501
--     "permission denied") e um trigger recusa a troca em qualquer caminho, inclusive
--     superuser (`place_immutable_field`). Única exceção: created_by → null pela ação
--     ON DELETE SET NULL da FK quando o perfil do autor é apagado.
--   * created_by: default auth.uid(), FK para profiles ON DELETE SET NULL (mesmo tratamento de
--     expenses.created_by: a exclusão de conta não apaga nem bloqueia os lugares). A política
--     de INSERT exige created_by = auth.uid().
--   * Lugares NÃO referenciam trip_members: remover um membro (ou ele sair) não é bloqueado
--     pelos lugares que ele criou; o lugar continua na viagem com o mesmo created_by.
--   * Normalização (trigger BEFORE INSERT/UPDATE): name aparado; address, area,
--     google_place_id e notes aparados, e string vazia vira null. Aparar remove espaço, tab,
--     CR, LF e form feed das pontas.
--   * google_place_id é único por viagem quando não é nulo (índice parcial). O trigger confere
--     antes e devolve `place_already_saved`; o índice fica como rede de segurança (23505,
--     índice trip_places_trip_google_place_id_key) para corridas fora do READ COMMITTED.
--   * Limite de 500 lugares por viagem (`too_many_places`). INSERT e troca de google_place_id
--     travam a linha da viagem com FOR NO KEY UPDATE (mesmo padrão de create_trip_invite),
--     o que serializa a contagem e a checagem de duplicata sem bloquear inserts em tabelas
--     filhas (que só pedem KEY SHARE).
--   * O trigger só trava/conta/confere depois de confirmar que quem escreve é owner/editor da
--     viagem (com sessão). Não membro e viewer não travam a viagem alheia nem descobrem, pelo
--     erro, se ela já tem um lugar ou quantos tem: o trigger não opina e a RLS recusa.
--   * lat/lng: os dois juntos ou nenhum; -90..90 e -180..180 (NaN e infinito são recusados).
--   * Futuro (Roteiro): atividades vão apontar para um lugar com place_id ON DELETE SET NULL.
--     A PK serve de alvo; unique (id, trip_id) também já existe, para permitir uma FK composta
--     (place_id, trip_id) que garanta lugar da mesma viagem, no padrão de trip_households.
--   * Sem Realtime nesta etapa.
--
-- Erros (message estável):
--   P0001 place_already_saved   google_place_id repetido na mesma viagem (INSERT/UPDATE)
--   P0001 too_many_places       viagem já tem 500 lugares (INSERT)
--   42501 place_immutable_field troca de trip_id/created_by fora da API (a API recebe antes
--                               42501 "permission denied" pelo GRANT de coluna)
--   23505 trip_places_trip_google_place_id_key  rede de segurança da duplicata
--   23514 checks: trip_places_name_length, trip_places_category_valid,
--         trip_places_address_length, trip_places_area_length,
--         trip_places_google_place_id_length, trip_places_notes_length,
--         trip_places_lat_range, trip_places_lng_range, trip_places_coords_pair
-- =============================================================================

-- -----------------------------------------------------------------------------
-- trip_places
-- -----------------------------------------------------------------------------
create table public.trip_places (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  name text not null,
  category text not null default 'other',
  address text,
  area text,
  google_place_id text,
  lat double precision,
  lng double precision,
  notes text,
  visited_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trip_places_name_length
    check (char_length(btrim(name)) >= 1 and char_length(name) <= 120),
  constraint trip_places_category_valid
    check (category in ('food', 'attraction', 'museum', 'viewpoint', 'nature', 'shopping',
                        'nightlife', 'lodging', 'other')),
  constraint trip_places_address_length
    check (address is null or char_length(address) <= 300),
  constraint trip_places_area_length
    check (area is null or char_length(area) <= 120),
  constraint trip_places_google_place_id_length
    check (google_place_id is null or char_length(google_place_id) between 1 and 300),
  constraint trip_places_notes_length
    check (notes is null or char_length(notes) <= 2000),
  constraint trip_places_lat_range check (lat is null or (lat >= -90 and lat <= 90)),
  constraint trip_places_lng_range check (lng is null or (lng >= -180 and lng <= 180)),
  constraint trip_places_coords_pair check ((lat is null) = (lng is null)),
  -- Alvo de uma futura FK composta (place_id, trip_id) das atividades do Roteiro.
  constraint trip_places_id_trip_id_key unique (id, trip_id)
);

comment on table public.trip_places is
  'Lugar que o grupo quer conhecer na viagem. Membros leem; owner/editor escrevem.';
comment on column public.trip_places.area is
  'Bairro ou cidade, usado para agrupar na tela.';
comment on column public.trip_places.google_place_id is
  'Place ID do Google; único por viagem quando preenchido (place_already_saved).';
comment on column public.trip_places.visited_at is
  'Quando o lugar foi visitado; null = ainda não visitado.';
comment on column public.trip_places.created_by is
  'Quem cadastrou (auth.uid(), imutável); null se a conta foi apagada.';

create index trip_places_trip_id_idx on public.trip_places (trip_id);
create unique index trip_places_trip_google_place_id_key
  on public.trip_places (trip_id, google_place_id)
  where google_place_id is not null;
create index trip_places_created_by_idx on public.trip_places (created_by)
  where created_by is not null;

-- -----------------------------------------------------------------------------
-- Trigger: normalização, imutabilidade, limite e duplicata
--
-- SECURITY DEFINER: precisa contar e conferir todas as linhas da viagem (não só as visíveis)
-- e travar a linha de trips. Só faz isso para owner/editor com sessão; sem sessão (servidor,
-- migrations) também confere, porque não há RLS para recusar depois.
-- -----------------------------------------------------------------------------
create function public.trip_places_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws text := E' \t\r\n\f';
begin
  -- Imutabilidade (vale para qualquer caminho).
  if tg_op = 'UPDATE' then
    if new.trip_id is distinct from old.trip_id then
      raise exception using errcode = '42501', message = 'place_immutable_field';
    end if;
    if new.created_by is distinct from old.created_by
      and not (
        -- ON DELETE SET NULL da FK: o perfil do autor já foi apagado.
        new.created_by is null
        and not exists (select 1 from public.profiles p where p.id = old.created_by)
      ) then
      raise exception using errcode = '42501', message = 'place_immutable_field';
    end if;
  end if;

  -- Normalização.
  new.name := btrim(new.name, v_ws);
  new.address := nullif(btrim(new.address, v_ws), '');
  new.area := nullif(btrim(new.area, v_ws), '');
  new.google_place_id := nullif(btrim(new.google_place_id, v_ws), '');
  new.notes := nullif(btrim(new.notes, v_ws), '');

  -- Só INSERT e troca de google_place_id precisam de limite/duplicata.
  if tg_op = 'UPDATE' and new.google_place_id is not distinct from old.google_place_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.google_place_id is null then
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
  perform 1 from public.trips t where t.id = new.trip_id for no key update;

  if tg_op = 'INSERT' and (
    select count(*) from public.trip_places p where p.trip_id = new.trip_id
  ) >= 500 then
    raise exception using errcode = 'P0001', message = 'too_many_places';
  end if;

  if new.google_place_id is not null and exists (
    select 1
    from public.trip_places p
    where p.trip_id = new.trip_id
      and p.google_place_id = new.google_place_id
      and p.id <> new.id
  ) then
    raise exception using errcode = 'P0001', message = 'place_already_saved';
  end if;

  return new;
end;
$$;

comment on function public.trip_places_before_write() is
  'Trigger BEFORE INSERT/UPDATE em trip_places: normaliza textos, trip_id/created_by imutáveis (place_immutable_field), até 500 por viagem (too_many_places) e google_place_id único por viagem (place_already_saved).';

create trigger trip_places_before_write
  before insert or update on public.trip_places
  for each row execute function public.trip_places_before_write();

create trigger trip_places_set_updated_at
  before update on public.trip_places
  for each row execute function public.set_updated_at();

revoke execute on function public.trip_places_before_write() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
revoke all on table public.trip_places from anon, authenticated;

grant select, delete on table public.trip_places to authenticated;
grant insert (trip_id, name, category, address, area, google_place_id, lat, lng, notes,
              visited_at, created_by)
  on table public.trip_places to authenticated;
grant update (name, category, address, area, google_place_id, lat, lng, notes, visited_at)
  on table public.trip_places to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.trip_places enable row level security;

create policy trip_places_select_member
  on public.trip_places for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

create policy trip_places_insert_owner_or_editor
  on public.trip_places for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])))
  );

create policy trip_places_update_owner_or_editor
  on public.trip_places for update
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))))
  with check (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));

create policy trip_places_delete_owner_or_editor
  on public.trip_places for delete
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[]))));
