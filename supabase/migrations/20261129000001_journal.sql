-- =============================================================================
-- Tripbook: diário da viagem (aba Diário)
--
-- Modelo:
--   trips 1──* journal_entries (memórias, textos e fotos escritos pelo caminho)
--   bucket privado trip-journal: <trip_id>/<entry_id>/<arquivo>
--
-- Decisões (produto):
--   * Ler: qualquer membro, inclusive viewer.
--   * Criar: qualquer membro, inclusive viewer (o diário é coletivo). created_by = auth.uid().
--   * Editar: só o autor e só enquanto for membro. id, trip_id e created_by são imutáveis.
--   * Apagar: o autor (enquanto membro) ou o owner da viagem (moderação).
--   * Sair ou ser removido da viagem não apaga nem bloqueia nada: as entradas ficam com o
--     mesmo created_by e continuam visíveis ao grupo (não há FK para trip_members).
--
-- Decisões (técnicas):
--   * Escrita direta pela API (sem RPC), com GRANT por coluna só para authenticated. anon não
--     tem nenhum privilégio.
--   * id é aceito no INSERT: o cliente gera o uuid da entrada. Isso deixa a criação idempotente
--     (reenvio com o mesmo id dá 23505 journal_entries_pkey em vez de duplicar).
--   * id, trip_id e created_by não têm GRANT de UPDATE (a API recebe 42501 "permission
--     denied") e um trigger recusa a troca em qualquer caminho (`journal_immutable_field`).
--     Exceção: created_by → null pela ação ON DELETE SET NULL da FK (conta apagada).
--   * Normalização (trigger BEFORE INSERT/UPDATE): title aparado, vazio vira null; body
--     aparado só nas pontas (espaço, tab, CR, LF e FF); o meio não muda. Os limites (title
--     ≤ 120, body 1..10000) valem depois de aparar.
--   * photo_paths: até 6 (check), cada um `<trip_id>/<id>/<nome>` com o trip_id e o id da
--     própria linha, sem repetir, sem `..`, nome [A-Za-z0-9._-] (até 120, sem começar com
--     ponto) terminando em .jpg, .jpeg, .png ou .webp, em minúsculas (`journal_invalid_photo_path`).
--     O banco NÃO confere se o arquivo existe no Storage.
--   * Dia: mesma janela de despesas e acertos (start_date − 1 ano .. end_date + 1 ano),
--     conferida no INSERT e quando day muda (`journal_day_out_of_window`). Mudar as datas da
--     viagem depois não apaga nem bloqueia entradas que ficaram fora da janela.
--   * Limite de 1000 entradas por viagem (`too_many_journal_entries`): o PostgREST corta as
--     respostas em 1000 linhas, então a listagem cabe numa leitura só. O INSERT trava a linha
--     da viagem com FOR NO KEY UPDATE (padrão de trip_places/itinerary_items), serializando
--     a contagem. Troca de day só lê as datas, sem trava. O trigger só trava/confere quando
--     quem escreve é membro da viagem (com sessão); não membro não trava a viagem alheia nem
--     descobre, pelo erro, as datas ou a contagem: o trigger não opina e a RLS recusa.
--   * Ordem de travas: INSERT trava só trips (a linha nova não é disputada). UPDATE trava só a
--     linha da entrada. DELETE trava só a entrada. Sem ciclo possível entre escritas do diário.
--     Risco residual aceito: apagar a viagem (trava trips e depois as entradas, em cascata)
--     durante um UPDATE de entrada não forma ciclo, porque o UPDATE não pede trips.
--   * Storage: upload SÓ DEPOIS de a entrada existir (ver o bloco do bucket, abaixo).
--   * Sem Realtime nesta etapa.
--
-- Erros (message estável):
--   P0001 journal_day_out_of_window   day fora de start_date − 1 ano .. end_date + 1 ano
--   P0001 too_many_journal_entries    viagem já tem 1000 entradas (INSERT)
--   P0001 journal_invalid_photo_path  caminho fora da pasta da entrada, repetido, null, com
--                                     `..` ou extensão não aceita
--   42501 journal_immutable_field     troca de id/trip_id/created_by fora da API (a API recebe
--                                     antes 42501 "permission denied" pelo GRANT de coluna)
--   23505 journal_entries_pkey        id já usado (reenvio da mesma criação)
--   23514 checks: journal_entries_title_length, journal_entries_body_length,
--         journal_entries_photo_paths_count
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Nome de arquivo de foto aceito (tabela e Storage usam a mesma regra)
-- -----------------------------------------------------------------------------
create function private.journal_photo_file_name_ok(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name is not null
    and char_length(p_name) <= 120
    and p_name ~ '^[A-Za-z0-9_-][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp)$'
    and strpos(p_name, '..') = 0;
$$;

comment on function private.journal_photo_file_name_ok(text) is
  'Nome de arquivo de foto do diário: [A-Za-z0-9._-], até 120, sem "..", termina em .jpg/.jpeg/.png/.webp.';

revoke execute on function private.journal_photo_file_name_ok(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- journal_entries
-- -----------------------------------------------------------------------------
create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day date not null,
  title text,
  body text not null,
  photo_paths text[] not null default '{}',
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint journal_entries_title_length
    check (title is null or char_length(title) between 1 and 120),
  constraint journal_entries_body_length
    check (char_length(btrim(body)) >= 1 and char_length(body) <= 10000),
  constraint journal_entries_photo_paths_count
    check (cardinality(photo_paths) <= 6 and coalesce(array_ndims(photo_paths), 1) = 1)
);

comment on table public.journal_entries is
  'Entrada do diário da viagem. Membros leem e criam; o autor edita; autor ou owner apagam.';
comment on column public.journal_entries.id is
  'Gerado pelo cliente antes de criar (idempotência); imutável.';
comment on column public.journal_entries.day is
  'Dia da memória; entre start_date − 1 ano e end_date + 1 ano (journal_day_out_of_window).';
comment on column public.journal_entries.photo_paths is
  'Até 6 caminhos no bucket trip-journal: <trip_id>/<id>/<arquivo>.';
comment on column public.journal_entries.created_by is
  'Autor (auth.uid(), imutável); null se a conta foi apagada.';

-- Listagem por viagem/dia, contagem por viagem e FK trip_id.
create index journal_entries_trip_day_idx on public.journal_entries (trip_id, day, created_at);
create index journal_entries_created_by_idx on public.journal_entries (created_by)
  where created_by is not null;

-- -----------------------------------------------------------------------------
-- Trigger: imutabilidade, normalização, fotos, janela do dia e limite
--
-- SECURITY DEFINER: precisa contar todas as entradas da viagem (não só as visíveis), ler as
-- datas e travar a linha de trips. Só faz isso para membros com sessão; sem sessão
-- (servidor, migrations) também confere, porque não há RLS para recusar depois.
-- -----------------------------------------------------------------------------
create function public.journal_entries_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_ws text := E' \t\r\n\f';
  v_prefix text;
  v_path text;
  v_start date;
  v_end date;
begin
  -- Imutabilidade (vale para qualquer caminho).
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.trip_id is distinct from old.trip_id then
      raise exception using errcode = '42501', message = 'journal_immutable_field';
    end if;
    if new.created_by is distinct from old.created_by
      and not (
        -- ON DELETE SET NULL da FK: o perfil do autor já foi apagado.
        new.created_by is null
        and not exists (select 1 from public.profiles p where p.id = old.created_by)
      ) then
      raise exception using errcode = '42501', message = 'journal_immutable_field';
    end if;
  end if;

  -- Normalização (só as pontas).
  new.title := nullif(btrim(new.title, v_ws), '');
  new.body := btrim(new.body, v_ws);

  -- Fotos: depende só da própria linha (não revela nada da viagem).
  if new.photo_paths is not null and cardinality(new.photo_paths) > 0 then
    v_prefix := new.trip_id::text || '/' || new.id::text || '/';
    if array_ndims(new.photo_paths) <> 1
      or array_position(new.photo_paths, null) is not null
      or cardinality(new.photo_paths)
         <> (select count(distinct p) from unnest(new.photo_paths) p) then
      raise exception using errcode = 'P0001', message = 'journal_invalid_photo_path';
    end if;
    foreach v_path in array new.photo_paths loop
      if coalesce(
        not starts_with(v_path, v_prefix)
        or not private.journal_photo_file_name_ok(substr(v_path, char_length(v_prefix) + 1)),
        true
      ) then
        raise exception using errcode = 'P0001', message = 'journal_invalid_photo_path';
      end if;
    end loop;
  end if;

  -- Janela do dia e limite: só no INSERT e quando day muda.
  if tg_op = 'UPDATE' and new.day is not distinct from old.day then
    return new;
  end if;
  if new.day is null then
    return new; -- not null recusa
  end if;

  -- Com sessão: quem não é membro não trava nem descobre nada; a RLS recusa.
  if v_uid is not null and not exists (
    select 1
    from public.trip_members m
    where m.trip_id = new.trip_id
      and m.user_id = v_uid
  ) then
    return new;
  end if;
  -- UPDATE: só o autor passa pela RLS; para os demais o trigger não opina.
  if v_uid is not null and tg_op = 'UPDATE' and old.created_by is distinct from v_uid then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- Serializa a contagem com outros INSERTs na mesma viagem (inexistente: a FK recusa).
    select t.start_date, t.end_date into v_start, v_end
    from public.trips t
    where t.id = new.trip_id
    for no key update;
  else
    select t.start_date, t.end_date into v_start, v_end
    from public.trips t
    where t.id = new.trip_id;
  end if;

  if not found then
    return new;
  end if;

  if new.day < (v_start - interval '1 year')::date
    or new.day > (v_end + interval '1 year')::date then
    raise exception using errcode = 'P0001', message = 'journal_day_out_of_window';
  end if;

  if tg_op = 'INSERT' and (
    select count(*) from public.journal_entries e where e.trip_id = new.trip_id
  ) >= 1000 then
    raise exception using errcode = 'P0001', message = 'too_many_journal_entries';
  end if;

  return new;
end;
$$;

comment on function public.journal_entries_before_write() is
  'Trigger BEFORE INSERT/UPDATE em journal_entries: id/trip_id/created_by imutáveis (journal_immutable_field), apara title/body, valida photo_paths (journal_invalid_photo_path), dia na janela da viagem (journal_day_out_of_window) e até 1000 por viagem (too_many_journal_entries).';

create trigger journal_entries_before_write
  before insert or update on public.journal_entries
  for each row execute function public.journal_entries_before_write();

create trigger journal_entries_set_updated_at
  before update on public.journal_entries
  for each row execute function public.set_updated_at();

revoke execute on function public.journal_entries_before_write() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Privilégios
-- -----------------------------------------------------------------------------
revoke all on table public.journal_entries from anon, authenticated;

grant select, delete on table public.journal_entries to authenticated;
grant insert (id, trip_id, day, title, body, photo_paths, created_by)
  on table public.journal_entries to authenticated;
grant update (day, title, body, photo_paths)
  on table public.journal_entries to authenticated;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.journal_entries enable row level security;

create policy journal_entries_select_member
  on public.journal_entries for select
  to authenticated
  using (trip_id = any (array(select private.my_trip_ids())));

create policy journal_entries_insert_member
  on public.journal_entries for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and trip_id = any (array(select private.my_trip_ids()))
  );

create policy journal_entries_update_author_member
  on public.journal_entries for update
  to authenticated
  using (
    created_by = (select auth.uid())
    and trip_id = any (array(select private.my_trip_ids()))
  )
  with check (
    created_by = (select auth.uid())
    and trip_id = any (array(select private.my_trip_ids()))
  );

create policy journal_entries_delete_author_or_owner
  on public.journal_entries for delete
  to authenticated
  using (
    (
      created_by = (select auth.uid())
      and trip_id = any (array(select private.my_trip_ids()))
    )
    or trip_id = any (array(select private.my_trip_ids_with_role(array['owner']::public.trip_role[])))
  );

-- =============================================================================
-- Storage: bucket privado trip-journal
--
-- Caminho: <trip_id>/<entry_id>/<arquivo>   (os dois uuids em hex minúsculo, como id::text)
--   SELECT → membros da viagem do 1º segmento
--   INSERT → autor da entrada <entry_id> daquela viagem, enquanto membro (a entrada PRECISA
--            existir: o cliente cria a entrada sem fotos, sobe os arquivos e depois grava
--            photo_paths). Nome do arquivo na mesma regra de photo_paths. No máximo 12 objetos
--            por pasta de entrada (6 em uso + folga para troca antes de apagar o antigo).
--            O teto é serializado por entrada (ver can_upload_journal_photo).
--   DELETE → membro da viagem que é owner, ou autor da entrada, ou quem subiu o objeto
--            (coalesce(owner_id, owner::text); `owner` uuid é obsoleto no Storage), para
--            limpar órfãos de upload que falhou.
--   UPDATE → nenhum (sem upsert nem mover/renomear).
--
-- Risco de custo aceito (decisão de produto, por enquanto): um único membro pode ocupar até
-- 1000 entradas × 12 objetos × 8 MB (~96 GB) por viagem. Não há cota por usuário nem por
-- viagem no banco; a evolução é uma cota somada em storage.objects.metadata ou numa Edge
-- Function de upload.
--
-- Por que não aceitar upload para uma entrada que "ainda não existe": a pasta é legível por
-- todos os membros. Um membro que lista o bucket vê <trip>/<E>/foto.jpg de uma entrada
-- pendente e pode (1) criar antes a entrada com o id E (o id é aceito no INSERT), tomando a
-- autoria das fotos alheias e fazendo o INSERT legítimo falhar com 23505; (2) subir arquivos
-- na pasta E antes do autor. Além disso, qualquer membro poderia encher o bucket com pastas
-- sem entrada. Com a entrada obrigatória, só o autor escreve na pasta da sua entrada.
--
-- Helpers SECURITY DEFINER (search_path = ''): validam o caminho SEM cast que possa falhar
-- (regex antes do ::uuid, dentro de plpgsql, com ordem garantida) e leem trip_members,
-- journal_entries e storage.objects sem depender da RLS de quem chama.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trip-journal',
  'trip-journal',
  false,
  8388608, -- 8 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- VOLATILE (não STABLE) de propósito: numa função STABLE todas as consultas usam o snapshot
-- da instrução que a chamou, e o count(*) feito depois de esperar a trava não veria o objeto
-- que a outra transação acabou de gravar. VOLATILE tira um snapshot novo por consulta (READ
-- COMMITTED, o nível do Storage API).
create function private.can_upload_journal_photo(p_name text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_trip uuid;
  v_entry uuid;
begin
  if v_uid is null
    or p_name is null
    or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
    or not private.journal_photo_file_name_ok(split_part(p_name, '/', 3)) then
    return false;
  end if;

  v_trip := split_part(p_name, '/', 1)::uuid;
  v_entry := split_part(p_name, '/', 2)::uuid;

  if not exists (
    select 1
    from public.journal_entries e
    join public.trip_members m on m.trip_id = e.trip_id and m.user_id = v_uid
    where e.id = v_entry
      and e.trip_id = v_trip
      and e.created_by = v_uid
  ) then
    return false;
  end if;

  -- Serializa uploads paralelos na mesma entrada: sem isso, N uploads simultâneos com a pasta
  -- em 11 contam 11 cada um e passam todos. A trava (de transação) só é pedida depois de
  -- conferir que quem chama é o autor membro, então ninguém trava a pasta alheia. Ela é a
  -- única trava pedida aqui (as leituras acima não travam linhas), o WITH CHECK roda antes de
  -- a linha entrar em storage.objects e nenhuma outra função pede advisory lock: quem espera
  -- não segura nada que o dono da trava precise. O Storage API grava um objeto por
  -- transação; uma transação manual com várias pastas em ordens diferentes só cairia no
  -- detector de deadlock (erro, sem travar). Colisão de hash só serializa à toa.
  perform pg_advisory_xact_lock(hashtextextended(v_trip::text || '/' || v_entry::text, 0));

  -- O prefixo só tem hex, '-' e '/': nenhum curinga de LIKE.
  return (
    select count(*)
    from storage.objects o
    where o.bucket_id = 'trip-journal'
      and o.name like v_trip::text || '/' || v_entry::text || '/%'
  ) < 12;
end;
$$;

comment on function private.can_upload_journal_photo(text) is
  'Política de INSERT do bucket trip-journal: autor (membro) da entrada <trip>/<entry>, nome de foto válido, até 12 objetos por entrada.';

create function private.can_delete_journal_photo(p_name text, p_object_owner text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_trip uuid;
  v_entry uuid;
  v_role public.trip_role;
begin
  if v_uid is null
    or p_name is null
    or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$' then
    return false;
  end if;

  v_trip := split_part(p_name, '/', 1)::uuid;
  v_entry := split_part(p_name, '/', 2)::uuid;

  select m.role into v_role
  from public.trip_members m
  where m.trip_id = v_trip
    and m.user_id = v_uid;

  if not found then
    return false;
  end if;

  if v_role = 'owner' or p_object_owner = v_uid::text then
    return true;
  end if;

  return exists (
    select 1
    from public.journal_entries e
    where e.id = v_entry
      and e.trip_id = v_trip
      and e.created_by = v_uid
  );
end;
$$;

comment on function private.can_delete_journal_photo(text, text) is
  'Política de DELETE do bucket trip-journal: membro da viagem que é owner, autor da entrada ou quem subiu o objeto.';

revoke execute on function private.can_upload_journal_photo(text) from public, anon;
revoke execute on function private.can_delete_journal_photo(text, text) from public, anon;
grant execute on function private.can_upload_journal_photo(text) to authenticated;
grant execute on function private.can_delete_journal_photo(text, text) to authenticated;

create policy trip_journal_select_member
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'trip-journal'
    and name ~ '^[^/]+/[^/]+/[^/]+$'
    and split_part(name, '/', 1) = any (array(select private.my_trip_ids()::text))
  );

create policy trip_journal_insert_entry_author
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'trip-journal'
    and private.can_upload_journal_photo(name)
  );

create policy trip_journal_delete_author_owner_or_uploader
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'trip-journal'
    and private.can_delete_journal_photo(name, coalesce(owner_id, owner::text))
  );
