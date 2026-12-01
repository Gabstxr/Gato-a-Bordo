-- =============================================================================
-- Gato a Bordo: o diário só aceita dias da viagem (pedido do produto em 01/12/2026)
--
-- Antes: o dia da memória podia ir de start_date − 1 ano a end_date + 1 ano (mesma janela de
-- despesas e acertos). Agora: só de start_date a end_date, inclusive.
--
-- * Mesma regra de antes para quando conferir: no INSERT e quando day muda. Mudar as datas da
--   viagem depois não apaga nem bloqueia entradas que ficaram fora; elas continuam editáveis sem
--   trocar o dia.
-- * Mesmo erro estável (P0001 journal_day_out_of_window): o cliente já o traduz.
-- * Entradas já gravadas fora das datas não mudam.
-- * Só substitui a função do trigger; o trigger, as permissões e o resto do corpo seguem iguais
--   aos de 20261129000001_journal.sql.
-- =============================================================================

create or replace function public.journal_entries_before_write()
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

  -- Dia dentro da viagem e limite: só no INSERT e quando day muda.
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

  -- Só os dias da viagem (de start_date a end_date, inclusive).
  if new.day < v_start or new.day > v_end then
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
  'Trigger BEFORE INSERT/UPDATE em journal_entries: id/trip_id/created_by imutáveis (journal_immutable_field), apara title/body, valida photo_paths (journal_invalid_photo_path), dia dentro das datas da viagem (journal_day_out_of_window) e até 1000 por viagem (too_many_journal_entries).';

revoke execute on function public.journal_entries_before_write() from public, anon, authenticated;

comment on column public.journal_entries.day is
  'Dia da memória; entre start_date e end_date da viagem (journal_day_out_of_window).';
