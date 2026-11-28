-- =============================================================================
-- Tripbook: criação de viagem idempotente
--
-- O cliente passa a gerar o uuid da viagem (`crypto.randomUUID()`) uma vez por tentativa de
-- criação e o reenvia em toda nova tentativa. Um timeout seguido de reenvio dá 23505
-- trips_pkey em vez de criar a viagem duas vezes (mesmo padrão do Diário).
--
-- Mudanças:
--   * GRANT de INSERT na coluna `id` de trips para authenticated. anon continua sem nada.
--     A RLS de INSERT (`created_by = auth.uid()`) não muda. id de viagem alheia dá 23505,
--     que a pkey já revelaria sem esta migration (não há leitura nova).
--   * trips_enforce_creator_limit: se já existe viagem com o mesmo id, o trigger não conta;
--     deixa a pkey recusar (23505). Sem isso, quem estava em 199 viagens e reenviava a
--     200ª (já gravada) recebia too_many_trips em vez de "já criada".
--
-- Compatibilidade: o frontend antigo (sem id no INSERT) continua funcionando; o default
-- gen_random_uuid() segue valendo.
--
-- Erros (message estável):
--   23505 trips_pkey      id já usado (reenvio da mesma criação)
--   P0001 too_many_trips  inalterado para ids novos
-- =============================================================================

grant insert (id) on table public.trips to authenticated;

create or replace function public.trips_enforce_creator_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Com sessão, created_by de outra pessoa é recusado pela RLS e por handle_new_trip; não
  -- trava o perfil alheio.
  if v_uid is not null and new.created_by is distinct from v_uid then
    return new;
  end if;

  -- Serializa criações concorrentes do mesmo usuário (perfil inexistente: a FK recusa).
  perform 1 from public.profiles p where p.id = new.created_by for no key update;

  -- Reenvio da mesma criação: a pkey recusa com 23505 (não conta como viagem nova). Conferido
  -- depois da trava: em dois envios simultâneos do mesmo id, o segundo já vê o primeiro gravado.
  if exists (select 1 from public.trips t where t.id = new.id) then
    return new;
  end if;

  if (select count(*) from public.trips t where t.created_by = new.created_by) >= 200 then
    raise exception using errcode = 'P0001', message = 'too_many_trips';
  end if;

  return new;
end;
$$;

comment on function public.trips_enforce_creator_limit() is
  'Trigger BEFORE INSERT em trips: até 200 viagens criadas por usuário (too_many_trips); id já existente fica para a pkey (23505).';

revoke execute on function public.trips_enforce_creator_limit() from public, anon, authenticated;
