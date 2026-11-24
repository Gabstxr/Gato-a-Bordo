-- =============================================================================
-- Tripbook: bucket privado de capas de viagem (trip-covers)
--
-- Caminho dos objetos: <trip_id>/<arquivo>   (ex.: 6f1c...e2/capa.webp)
--   leitura            → membros da viagem
--   envio/troca/apagar → owner ou editor da viagem
--
-- Como o caminho é validado (sem cast, logo sem erro de cast):
--   * `name ~ '^[^/]+/[^/]+$'`: exatamente uma pasta e um nome de arquivo não vazio;
--   * a pasta precisa ser IGUAL (texto) a `id::text` de uma viagem do usuário. Como
--     `uuid::text` é canônico e minúsculo, isso já exige o formato de UUID em hex
--     minúsculo, o mesmo aceito pelo CHECK de public.trips.cover_path.
-- As viagens do usuário são calculadas uma vez por comando (InitPlan), não por objeto, e
-- não há chamada de função por linha.
-- =============================================================================

-- Reaplicar a migration (ou um bucket criado antes à mão) força as configurações seguras.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trip-covers',
  'trip-covers',
  false,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- RLS de storage.objects já vem habilitada no Supabase; aqui só as políticas do bucket.
create policy trip_covers_select_member
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (array(select private.my_trip_ids()::text))
  );

create policy trip_covers_insert_owner_or_editor
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (
      array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])::text)
    )
  );

create policy trip_covers_update_owner_or_editor
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (
      array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])::text)
    )
  )
  with check (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (
      array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])::text)
    )
  );

create policy trip_covers_delete_owner_or_editor
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (
      array(select private.my_trip_ids_with_role(array['owner', 'editor']::public.trip_role[])::text)
    )
  );
