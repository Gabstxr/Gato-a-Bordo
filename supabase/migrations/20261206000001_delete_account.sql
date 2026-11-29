-- =============================================================================
-- Gato a Bordo: excluir conta (LGPD, decisão 2.1 / item 1.10 de docs/PENDENCIAS.md)
--
-- Fluxo: a Edge Function `delete-account` valida o JWT e a senha atual de quem chama e
-- apaga SÓ esse usuário em auth.users (Admin API, service_role fica na função). O trigger
-- on_auth_user_deleted faz o resto na MESMA transação do DELETE: ou tudo acontece, ou nada.
-- Vale também para quem apagar o usuário pelo painel do Supabase (mas aí a limpeza do
-- Storage, que fica na função, não roda).
--
-- Regras (public.handle_deleted_user):
--   1. Viagem em que a pessoa é owner:
--      * com outro membro ativo (perfil não excluído): a posse passa para o editor mais
--        antigo; sem editor, para o viewer mais antigo (joined_at, depois user_id). O
--        herdeiro vira owner e também trips.created_by. A pessoa fica como viewer.
--      * sem outro membro ativo: a viagem é apagada com tudo (despesas, lugares, roteiro,
--        diário, membros). Os arquivos do Storage (capa e fotos) a função apaga depois,
--        pela Storage API: SQL não apaga objeto do Storage.
--   2. Convites criados pela pessoa são apagados (o convite vale pela autoridade de quem
--      o criou).
--   3. Viagem sem movimentação financeira dela: a pessoa sai (linha de trip_members
--      apagada). Com movimentação (pagou, tem parte, é from/to de acerto ou é de núcleo
--      com despesa conjunta: a mesma regra do trigger member_has_finance), a linha fica,
--      como viewer, porque as FKs compostas de despesas, partes e acertos apontam para ela.
--   4. Perfil: sem linha em trip_members e sem referência que impeça, é apagado (as
--      autorias em lugares, roteiro, diário e despesas viram null pelo ON DELETE SET NULL).
--      Senão, é anonimizado: display_name 'Conta excluída', avatar_url null, deleted_at
--      preenchido. Despesas, partes e acertos continuam com o mesmo id, então os saldos
--      dos outros membros não mudam.
--
-- Mudança de esquema:
--   * profiles.id deixa de ter FK para auth.users (profiles_id_fkey, ON DELETE CASCADE):
--     o perfil anonimizado precisa sobreviver ao login apagado. O trigger acima substitui
--     o cascade. Ids de auth.users são uuid aleatórios; um cadastro novo não reusa um id.
--   * profiles.deleted_at (timestamptz, null = conta ativa). Sem GRANT de UPDATE: só o
--     trigger preenche.
--
-- Trocas de role no trigger: rodam em contexto de servidor (sem auth.uid(); current_user é
-- o dono da função), então trip_members_guard_role_change deixa passar, como nas
-- migrations. A ordem rebaixa o owner antes de promover o herdeiro (índice de um owner).
--
-- Riscos aceitos (documentados em docs/banco.md, "Excluir conta"):
--   * O herdeiro pode passar do limite de 200 viagens criadas (o limite só vale no INSERT).
--   * Acerto PENDENTE para a conta excluída nunca será confirmado (ela não entra mais);
--     owner/editor podem apagá-lo. Pendente não entra no saldo, então nada muda.
--   * Os outros ainda podem registrar despesa com a conta excluída (ela segue membro).
-- =============================================================================

alter table public.profiles drop constraint profiles_id_fkey;

alter table public.profiles add column deleted_at timestamptz;

comment on column public.profiles.deleted_at is
  'Quando a conta foi excluída (perfil anonimizado mantido pelo histórico financeiro). Null = conta ativa.';
comment on table public.profiles is
  'Perfil público do usuário, criado por trigger no cadastro. Na exclusão da conta é apagado ou anonimizado (deleted_at).';

revoke insert (deleted_at), update (deleted_at) on table public.profiles from anon, authenticated;

create function public.handle_deleted_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := old.id;
  v_trip uuid;
  v_heir uuid;
begin
  -- Serializa TODAS as exclusões de conta (são raras). Sem isso, duas exclusões ao mesmo
  -- tempo (owner e o herdeiro) poderiam apagar a linha recém-promovida do herdeiro e deixar
  -- a viagem sem owner. Com a trava, a segunda já enxerga a promoção da primeira.
  perform pg_advisory_xact_lock(hashtext('tripbook:delete_account'));

  perform 1 from public.profiles p where p.id = v_user for update;
  if not found then
    return null;
  end if;

  -- 1. Viagens em que é owner: transfere ou apaga.
  for v_trip in
    select m.trip_id
    from public.trip_members m
    where m.user_id = v_user
      and m.role = 'owner'
    order by m.trip_id
  loop
    select m.user_id into v_heir
    from public.trip_members m
    join public.profiles p on p.id = m.user_id
    where m.trip_id = v_trip
      and m.user_id <> v_user
      and p.deleted_at is null
    order by (m.role = 'editor') desc, m.joined_at, m.user_id
    limit 1;

    if v_heir is null then
      delete from public.trips t where t.id = v_trip;
    else
      update public.trip_members m
         set role = 'viewer'
       where m.trip_id = v_trip and m.user_id = v_user;
      update public.trip_members m
         set role = 'owner'
       where m.trip_id = v_trip and m.user_id = v_heir;
    end if;
  end loop;

  -- created_by é RESTRICT e entra na política de leitura de trips: passa para o owner atual.
  update public.trips t
     set created_by = m.user_id
    from public.trip_members m
   where t.created_by = v_user
     and m.trip_id = t.id
     and m.role = 'owner';

  -- 2. Convites que a pessoa criou.
  delete from public.trip_invites i where i.created_by = v_user;

  -- 3. Sai das viagens sem movimentação; nas outras fica como viewer.
  for v_trip in
    select m.trip_id from public.trip_members m where m.user_id = v_user order by m.trip_id
  loop
    begin
      delete from public.trip_members m where m.trip_id = v_trip and m.user_id = v_user;
    exception
      when raise_exception then
        if sqlerrm <> 'member_has_finance' then
          raise;
        end if;
        update public.trip_members m
           set role = 'viewer'
         where m.trip_id = v_trip and m.user_id = v_user and m.role <> 'viewer';
    end;
  end loop;

  -- 4. Perfil: apaga se puder; senão anonimiza.
  if not exists (select 1 from public.trip_members m where m.user_id = v_user) then
    begin
      delete from public.profiles p where p.id = v_user;
      return null;
    exception
      when foreign_key_violation or restrict_violation then
        null; -- ainda referenciado (ex.: confirmed_by de um acerto): anonimiza abaixo.
    end;
  end if;

  update public.profiles p
     set display_name = 'Conta excluída',
         avatar_url = null,
         deleted_at = now()
   where p.id = v_user;

  return null;
end;
$$;

comment on function public.handle_deleted_user() is
  'Trigger AFTER DELETE em auth.users: transfere ou apaga as viagens da pessoa, tira-a das viagens sem movimentação e apaga ou anonimiza o perfil.';

create trigger on_auth_user_deleted
  after delete on auth.users
  for each row execute function public.handle_deleted_user();

revoke execute on function public.handle_deleted_user() from public, anon, authenticated;
