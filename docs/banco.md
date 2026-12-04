# Banco de dados (Supabase)

> Parte da documentação do Gato a Bordo (antigo Tripbook). O resumo e as regras gerais estão no [CLAUDE.md](../CLAUDE.md). Ao mudar o comportamento desta área, atualize **este** arquivo.

Modelo de dados, migrations por área, limites e erros estáveis, e como conectar um projeto.

## Implementado (`supabase/migrations/20261120000001…` e `…0002…`)

| Tabela / objeto      | Campos principais                                                                                                                        | Regras                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`           | `id` (= `auth.users.id`, sem FK desde `20261206000001`), `display_name`, `avatar_url` (só `https://`), `deleted_at`                      | criado por trigger no cadastro; o usuário vê o próprio e o de quem divide viagem; atualiza só `display_name` (`avatar_url` sem escrita pela API desde `20261130000001`); sem nome no cadastro, `Viajante`                                          |
| `trips`              | `id`, `title`, `destination`, `start_date`, `end_date`, `currency` (ISO, padrão BRL), `budget_cents`, `cover_path`, `created_by`         | membro lê; owner/editor atualizam; só owner apaga; `CHECK end_date >= start_date`; `cover_path` começa com `<id>/`; `created_by` imutável; até 200 criadas por usuário (`too_many_trips`); moeda travada com despesa ou acerto (`currency_locked`) |
| `trip_members`       | `trip_id`, `user_id`, `role` (`owner`/`editor`/`viewer`)                                                                                 | criador vira owner por trigger; **sem INSERT pela API** (só convite); um único owner; owner muda papel e remove os demais; editor/viewer podem sair                                                                                                |
| `trip_invites`       | `id`, `trip_id`, `role` (`editor`/`viewer`), `token_hash` (sha256), `created_by`, `expires_at` (+7 dias), `accepted_at/by`, `revoked_at` | só o owner lê e revoga; `token_hash` nunca legível pela API (grant por coluna); sem INSERT/DELETE direto; até 50 pendentes por viagem                                                                                                              |
| RPCs de convite      | `create_trip_invite(trip, role)`, `get_trip_invite(token)`, `accept_trip_invite(token)`                                                  | `SECURITY DEFINER`, só `authenticated`, sempre POST; erros estáveis em `message` (`invite_expired`, `invite_used`, `already_member`…)                                                                                                              |
| bucket `trip-covers` | caminho `<trip_id>/<arquivo>`                                                                                                            | privado, 5 MB, jpeg/png/webp; membro lê; owner/editor enviam; até 20 objetos por pasta (`too_many_cover_uploads`)                                                                                                                                  |
| schema `private`     | `my_trip_ids()`, `my_trip_ids_with_role()`, `my_co_member_ids()`, `is_trip_member()`, `trip_role_of()`                                   | helpers `SECURITY DEFINER` fora da API; políticas usam `= any(array(select …))` para usar índice                                                                                                                                                   |

**Pendências de produto no banco:**

- **Arquivos ao apagar viagem:** o app apaga a viagem pela Edge Function `delete-trip` (token do usuário, RLS de owner), que depois apaga as pastas `<trip_id>/` de `trip-covers` e `trip-journal` com `service_role` (`supabase/functions/_shared/trip-files.ts`, também usado pelo `delete-account`). DELETE direto pela API (sem o app) ainda deixa os arquivos: risco aceito, ninguém os lê.
- **Concorrência real no aceite:** o PGlite tem uma conexão só; o `FOR UPDATE` do `accept_trip_invite` é testado com duas conexões no Postgres local do Supabase CLI (`supabase/local-tests/concurrency.test.ts`, `npm run test:db-local`): o segundo aceite espera e recebe `invite_used`.
- **Tipos gerados:** `src/types/database.ts` vem do `supabase gen types` (gerado do projeto ligado em 28/11/2026). Único ajuste manual: em `get_trip_invite`, os campos da viagem são `string | null` (vêm nulos para convite inválido de não membro), mas o `gen types` marca como não nulos. Ao regenerar, reaplique o ajuste e os comentários do topo do arquivo, e rode `npx prettier --write src/types/database.ts`. Sem Docker, gere do remoto (comando remoto: pedir autorização): `npx supabase gen types --lang typescript --remote --schema public > src/types/database.ts`.

**Criação de viagem idempotente (`20261205000001_idempotent_create_trip.sql`, aplicada no projeto ligado em 28/11/2026):**

- `authenticated` tem GRANT de INSERT na coluna `id` de `trips`. A tela Nova viagem gera o `id` uma vez (`crypto.randomUUID()`) e o reenvia em toda tentativa (`createTrip` em `src/features/trips/trips-api.ts`).
- Reenvio com o mesmo id dá `23505 trips_pkey`. O cliente trata como "já criada": regrava os campos com os valores atuais (UPDATE por `id`) e segue para a capa. Se o UPDATE não acha a linha (id de viagem que o usuário não vê), é falha do tipo "server".
- `trips_enforce_creator_limit` ignora id já existente (deixa a pkey recusar), conferido depois da trava do perfil. Quem está em 200 viagens e reenvia a 200ª recebe 23505, não `too_many_trips`.
- RLS de INSERT inalterada; `id` sem GRANT de UPDATE; anon sem acesso. Testes em `supabase/tests/idempotent-trip.test.ts`.
- Compatível com o frontend antigo (sem `id`, vale o default). **Ordem de deploy:** aplicar a migration antes do frontend que envia `id` (senão o INSERT dá `42501 permission denied`).

## Excluir conta (`supabase/migrations/20261206000001_delete_account.sql` e `supabase/functions/delete-account`)

Decisão 2.1 (LGPD), item 1.10 de `docs/PENDENCIAS.md`. Migration aplicada no projeto ligado e função publicada em 29/11/2026. **Escolha:** manter `profiles` anonimizado em vez de trocar as FKs de despesas, partes e acertos. Os `RESTRICT`/NO ACTION continuam, e o histórico financeiro segue com o mesmo id, então os saldos dos outros não mudam.

- **Fluxo:** a tela Conta chama a Edge Function `delete-account` (`client.functions.invoke`) com a senha atual. A função pega o usuário do JWT (`auth.getUser(token)`, nunca do corpo), confere a senha (`signInWithPassword` com a anon key) e apaga **só esse** usuário com a Admin API (`service_role`, só dentro da função). Respostas: 200 `{ deleted: true }`, 400 `invalid_request`, 401 `not_authenticated`, 403 `wrong_password`, 405, 429 `too_many_attempts` (limite do Auth), 500 `server_error`. Regra em `handler.ts` (testada no Vitest); `index.ts` só liga ao Supabase (Deno).
- **Trigger `on_auth_user_deleted`** (`public.handle_deleted_user`, `SECURITY DEFINER`, `search_path = ''`, sem EXECUTE para anon/authenticated) faz o resto na mesma transação do DELETE em `auth.users` (vale também para exclusão pelo painel). Não há RPC: a autorização (o próprio usuário) fica na função, e o trigger roda em contexto de servidor.
  1. Viagem em que é owner, com outro membro ativo (perfil sem `deleted_at`): passa para o editor mais antigo, senão o viewer mais antigo (`joined_at`, depois `user_id`). O herdeiro vira owner e `trips.created_by`; a pessoa fica como viewer.
  2. Viagem sem outro membro ativo: apagada com tudo (cascade).
  3. Convites criados pela pessoa: apagados.
  4. Viagem sem movimentação dela: sai (linha de `trip_members` apagada). Com movimentação (mesma regra do `member_has_finance`): a linha fica, como viewer.
  5. Perfil: sem linha em `trip_members`, é apagado (autorias em lugares, roteiro, diário e despesas viram null pelo `ON DELETE SET NULL`). Senão, anonimizado: `display_name = 'Conta excluída'`, `avatar_url = null`, `deleted_at` preenchido (sem GRANT de escrita).
- **Esquema:** `profiles_id_fkey` (`profiles.id → auth.users ON DELETE CASCADE`) foi removida; o trigger substitui o cascade.
- **Storage:** SQL não apaga objeto do Storage. A função guarda as viagens em que a pessoa era owner antes do DELETE e, depois, apaga os arquivos (`trip-covers/<trip>/*` e `trip-journal/<trip>/<entrada>/*`) das que sumiram. Falha aqui não desfaz a exclusão (fica no log da função; os órfãos não são lidos por ninguém).
- **Riscos aceitos:** o herdeiro pode passar de 200 viagens criadas (limite só no INSERT); acerto pendente para a conta excluída nunca é confirmado (owner/editor podem apagá-lo; pendente não entra no saldo); os outros ainda podem lançar despesa com a conta excluída; fotos do diário que ela enviou em viagens que continuam ficam (são conteúdo da viagem); a função não tem limite próprio de tentativas de senha (vale o do Auth, contado pelo IP da função, então compartilhado entre usuários); a exclusão pelo painel do Supabase roda o trigger, mas não a limpeza do Storage (capas e fotos das viagens apagadas ficam órfãs). As exclusões de conta são serializadas por `pg_advisory_xact_lock`: duas ao mesmo tempo (owner e herdeiro) poderiam deixar a viagem sem owner.
- **Testes:** `supabase/tests/delete-account.test.ts` (PGlite: transferência, viagem só dela, histórico financeiro com saldos iguais, não autorizado) e `supabase/tests/delete-account-function.test.ts` (handler).

## Lugares (`supabase/migrations/20261127000001_trip_places.sql`, aplicada)

| Tabela        | Campos principais                                                                                                                                                                                                                 | Regras                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip_places` | `name` (1–120), `category` (`food`/`attraction`/`museum`/`viewpoint`/`nature`/`shopping`/`nightlife`/`lodging`/`other`), `address`, `area`, `google_place_id`, `lat`/`lng` (juntos), `notes` (≤ 2000), `visited_at`, `created_by` | membro lê; owner/editor criam, editam e apagam; `trip_id`/`created_by` imutáveis; grants por coluna; até 500 por viagem (`too_many_places`); `google_place_id` único por viagem (`place_already_saved`); remover membro não é bloqueado |

- O trigger só aplica limite e duplicata para owner/editor, para que viewer e não membro não descubram pelo erro o que existe.
- `unique (id, trip_id)` prepara a FK composta do Roteiro (`place_id` com `ON DELETE SET NULL`).
- Busca no Google: `getPointsOfInterestService` (`src/lib/google-places.ts`); o nome e a categoria vêm da previsão do autocomplete e o `fetchFields` pede só campos Essentials (endereço, localização, componentes). O endereço salvo é curto (`shortAddress`: "Rua, número - Bairro, CEP", sem cidade, estado nem referências como "esquina com…"; sem rua, fica o endereço completo do Google; pedido do produto em 01/12/2026, vale só para lugares escolhidos daqui em diante). Link do Maps com `buildGoogleMapsUrl`.
- Telas em `src/features/places` e rotas `lugares`, `lugares/novo`, `lugares/:placeId`. Cadernos com tela própria ficam em `IMPLEMENTED_NOTEBOOKS` (`trip-modules.ts`).

## Roteiro (`supabase/migrations/20261128000001_itinerary.sql`)

- `itinerary_items`: `day` (dentro de `start_date..end_date` ao criar ou trocar de dia, `itinerary_day_out_of_trip`), `starts_at_time`/`ends_at_time` (fim exige início; fim menor = termina no dia seguinte), `title` (1–120), `kind` (`activity`/`meal`/`transport`/`lodging`/`other`), `kind_label` (tipo criado pelo grupo, 1–40 caracteres sem espaços nas pontas, só com `kind = 'other'`; check `itinerary_items_kind_label_valid`, 23514; os tipos da viagem saem de `distinct kind_label`, sem tabela própria; migration `20261207000001`), `place_id` (FK composta para `trip_places`, `ON DELETE SET NULL (place_id)`), `location_text`, `booking_ref`, `notes`, `position`.
- Permissões iguais às de Lugares (membro lê; owner/editor escrevem; grants por coluna). Até 1000 itens por viagem (`too_many_itinerary_items`). Sem `position` no INSERT ou ao trocar de dia, o item vai para o fim do dia.
- Reordenar só pela RPC `reorder_itinerary_day(trip, day, ids[])`, com todos os ids do dia (`itinerary_reorder_mismatch` se a lista estiver desatualizada). Ordem de travas: itens do dia → `trips`, a mesma do UPDATE. Apagar a viagem ou um lugar durante uma edição ainda pode dar 40P01 (o cliente mostra `conflict`).
- Itens fora das datas atuais da viagem continuam existindo e aparecem num bloco à parte.
- Telas em `src/features/itinerary`; escrita compartilhada em `src/lib/supabase-write.ts` (`runWrite`) e `BackLink` em `src/components/back-link.tsx`.

## Diário (`supabase/migrations/20261129000001_journal.sql`)

- `journal_entries`: `day` (entre `start_date` e `end_date` da viagem ao criar ou trocar de dia, `journal_day_out_of_window`; migration `20261208000001`, antes era ±1 ano; memórias antigas fora das datas continuam e podem ser editadas sem trocar o dia), `title` (≤ 120), `body` (1–10000), `photo_paths` (≤ 6, sempre `<trip_id>/<id>/<uuid>.<jpg|jpeg|png|webp>`), `created_by`. O `id` é gerado no cliente (criação idempotente: 23505 na pkey = já criada).
- Permissões: qualquer membro (inclusive viewer) lê e cria; só o autor membro edita; autor membro ou owner apaga. Ex-membro mantém a autoria. Até 1000 entradas por viagem (limite do PostgREST).
- Bucket privado `trip-journal` (8 MB, jpeg/png/webp): upload só **depois** que a entrada existe e só pelo autor (evita sequestro de pasta), até 12 objetos por entrada (advisory lock por entrada); delete por autor, owner ou quem subiu (`coalesce(owner_id, owner::text)`); sem UPDATE.
- Fluxo do cliente: insert sem fotos → upload → update de `photo_paths`. Arquivos recém-enviados só são removidos em recusa definitiva, nunca em falha de rede. Apagar: listar a pasta, apagar a linha, remover os arquivos. URLs assinadas de 1 h, renovadas pelo hook `useJournalPhotoUrls`.
- Risco aceito: custo de Storage (até 1000 × 12 × 8 MB por viagem) e órfãos sem limpeza automática.

## Endurecimento de segurança (`supabase/migrations/20261130000001_security_hardening.sql`, aplicada)

Limites e erros novos (todos `P0001`, `message` estável; triggers `SECURITY DEFINER` que travam a linha de `trips` com `FOR NO KEY UPDATE`, ou a de `profiles` no limite de viagens, e só contam para quem tem permissão de escrever, para viewer e não membro não descobrirem nada pelo erro):

| Erro                           | Limite / regra                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `too_many_expenses`            | 1000 despesas por viagem (trigger em `expenses`, disparado pelo `create_expense`)                |
| `too_many_settlements`         | 1000 acertos por viagem (conferido antes do limite por autor)                                    |
| `too_many_settlements_by_user` | 200 acertos registrados pelo mesmo `created_by` na viagem                                        |
| `currency_locked`              | trocar `trips.currency` com despesa ou acerto na viagem (reenviar a mesma moeda passa)           |
| `too_many_trips`               | 200 viagens criadas por usuário (`created_by`)                                                   |
| `too_many_households`          | 50 núcleos por viagem                                                                            |
| `too_many_cover_uploads`       | 20 objetos por pasta no bucket `trip-covers` (INSERT e UPDATE/mover; o próprio objeto não conta) |

- `too_many_cover_uploads` é levantado dentro da política do Storage, e o Storage API não repassa o `message`: o cliente recebe `database error, code: P0001` (conferido no Supabase local em 29/11/2026, `supabase/local-tests/storage-limits.test.ts`). Como P0001 só sai desse limite nas políticas do `trip-covers`, `uploadCover` trata esse formato como `too_many_cover_uploads`.
- `trip_members_guard_joint_household` agora filtra por `trip_id` (defesa em profundidade, sem mudança de comportamento).
- `handle_new_user`: sem `display_name`/`full_name`/`name` nos metadados, o nome é `Viajante` (antes era a parte do e-mail). Perfis existentes não mudam.
- `profiles.avatar_url`: o app não grava a coluna; o UPDATE dela foi revogado de `authenticated` (42501 `permission denied`). Quando houver avatar, criar o caminho de escrita (bucket próprio ou CHECK restrito ao host do Storage).
- Corrida entre apagar a viagem e `create_expense` pode dar 40P01 (mesmo risco aceito do Roteiro). Concorrência real dos novos limites só foi verificada pelo código (PGlite tem uma conexão).

## Pessoas fora do app (`supabase/migrations/20261209000001_expense_outside_people.sql`, aplicada em 04/12/2026)

`expenses.extra_people` (0..50, só na divisão igual) e `p_extra_people` em `create_expense`/`update_expense`. Regras, exemplo, ordem de deploy e rollback em [docs/financeiro.md](financeiro.md), "Pessoas fora do app". A migration troca as assinaturas de `create_expense`, `update_expense`, `private.validate_expense` e `private.check_expense_replay` (drop + create, sem sobrecarga) e recria `private.assert_expense_consistent`. Testes em `supabase/tests/outside-people.test.ts`.

## Plano anual e limite de pessoas (`supabase/migrations/20261210000001_billing_access.sql`, aplicada em 04/12/2026, desligada)

Nasce **desligado**: com `private.billing_settings.enforced_since` nulo, nada muda. A cobrança em si fica na Central (`E:\central-cobranca`, contrato em `docs/integrar-app.md` de lá).

- **Regras quando ligado:** até 6 pessoas por viagem no grátis; até 30 se qualquer pessoa da viagem tem plano pago. Vencer não tira ninguém nem apaga nada. Viagens criadas antes de `enforced_since` ficam isentas. Conta excluída que ficou na viagem não ocupa vaga.
- **Onde:** triggers `BEFORE INSERT` em `trip_members` (conta sob uma trava consultiva por viagem, `pg_advisory_xact_lock`; não trava a linha de `trips`, para não dar deadlock com a exclusão de conta) e em `trip_invites` (conta também os convites pendentes). Erro `P0001 trip_full`; o convite não é consumido.
- **Acesso:** `private.billing_access` (`user_id`, `version`, `access_until`). O app não lê nem escreve. Só `apply_billing_notice`, executável apenas por `service_role`, grava, e ignora versão igual ou menor.
- **Edge Function `billing-notice`:** recebe o aviso da Central e confere a assinatura HMAC e a idade (5 min). Segredo `BILLING_APP_SECRET`, igual ao `APP_SECRET_GATO_A_BORDO` da Central.
- **Edge Function `delete-account`:** com `BILLING_URL` definido, cancela a assinatura antes de apagar; se a Central não confirmar, responde 502 `subscription_not_canceled` e a conta fica.
- **Tela:** `/planos` (`src/pages/plans-page.tsx`, `src/features/billing/`), só com `VITE_BILLING_URL`. Consulta a Central com o login da pessoa; voltar do pagamento não libera nada.
- **Ligar e desligar:** item 1.14 de `docs/PENDENCIAS.md`.
- **Testes:** `supabase/tests/billing-access.test.ts`, `billing-notice-function.test.ts`, `delete-account-function.test.ts`, `src/pages/plans-page.test.tsx` e a disputa pela última vaga em `supabase/local-tests/concurrency.test.ts`.

## Conectar a um projeto Supabase (passo do usuário)

1. Criar o projeto no painel do Supabase.
2. Copiar `.env.example` para `.env.local` e preencher a URL e a anon key. Nunca usar a `service_role`.
3. Aplicar as migrations, o que exige autorização explícita: `npx supabase link --project-ref <ref>` e depois `npx supabase db push --remote` (no Supabase CLI 3 o `db push` sem `--remote` mira o banco local; confira antes com `--dry-run`).
4. Em Auth → URL Configuration, incluir `<origem>/entrar` nos redirects permitidos.
5. Publicar a Edge Function de excluir conta: `npx supabase functions deploy delete-account` (as variáveis `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` o Supabase já define; não crie segredo com a `service_role` no repositório).
6. Regenerar os tipos com `npm run db:types` (banco local), ou com `--remote` no projeto ligado; depois, reaplicar o ajuste de `get_trip_invite` (ver "Tipos gerados").
