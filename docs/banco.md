# Banco de dados (Supabase)

> Parte da documentação do Gato a Bordo (antigo Tripbook). O resumo e as regras gerais estão no [CLAUDE.md](../CLAUDE.md). Ao mudar o comportamento desta área, atualize **este** arquivo.

Modelo de dados, migrations por área, limites e erros estáveis, e como conectar um projeto.

## Implementado (`supabase/migrations/20261120000001…` e `…0002…`)

| Tabela / objeto      | Campos principais                                                                                                                        | Regras                                                                                                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`           | `id` (= `auth.users.id`), `display_name`, `avatar_url` (só `https://`)                                                                   | criado por trigger no cadastro; o usuário vê o próprio e o de quem divide viagem; atualiza só `display_name` (`avatar_url` sem escrita pela API desde `20261130000001`); sem nome no cadastro, `Viajante`                                          |
| `trips`              | `id`, `title`, `destination`, `start_date`, `end_date`, `currency` (ISO, padrão BRL), `budget_cents`, `cover_path`, `created_by`         | membro lê; owner/editor atualizam; só owner apaga; `CHECK end_date >= start_date`; `cover_path` começa com `<id>/`; `created_by` imutável; até 200 criadas por usuário (`too_many_trips`); moeda travada com despesa ou acerto (`currency_locked`) |
| `trip_members`       | `trip_id`, `user_id`, `role` (`owner`/`editor`/`viewer`)                                                                                 | criador vira owner por trigger; **sem INSERT pela API** (só convite); um único owner; owner muda papel e remove os demais; editor/viewer podem sair                                                                                                |
| `trip_invites`       | `id`, `trip_id`, `role` (`editor`/`viewer`), `token_hash` (sha256), `created_by`, `expires_at` (+7 dias), `accepted_at/by`, `revoked_at` | só o owner lê e revoga; `token_hash` nunca legível pela API (grant por coluna); sem INSERT/DELETE direto; até 50 pendentes por viagem                                                                                                              |
| RPCs de convite      | `create_trip_invite(trip, role)`, `get_trip_invite(token)`, `accept_trip_invite(token)`                                                  | `SECURITY DEFINER`, só `authenticated`, sempre POST; erros estáveis em `message` (`invite_expired`, `invite_used`, `already_member`…)                                                                                                              |
| bucket `trip-covers` | caminho `<trip_id>/<arquivo>`                                                                                                            | privado, 5 MB, jpeg/png/webp; membro lê; owner/editor enviam; até 20 objetos por pasta (`too_many_cover_uploads`)                                                                                                                                  |
| schema `private`     | `my_trip_ids()`, `my_trip_ids_with_role()`, `my_co_member_ids()`, `is_trip_member()`, `trip_role_of()`                                   | helpers `SECURITY DEFINER` fora da API; políticas usam `= any(array(select …))` para usar índice                                                                                                                                                   |

**Pendências de produto no banco:**

- **Excluir conta:** `trips.created_by ON DELETE RESTRICT` impede apagar quem criou viagens. Falta decidir entre transferir a posse e apagar as viagens.
- **Capas órfãs:** ao apagar uma viagem, a capa continua no Storage. A limpeza precisa de Edge Function ou job com `service_role`.
- **Concorrência real no aceite:** o PGlite tem uma conexão só; o `FOR UPDATE` do `accept_trip_invite` precisa de um teste com duas conexões no Postgres local do Supabase CLI.
- **Tipos gerados:** `src/types/database.ts` vem do `supabase gen types` (gerado do projeto ligado em 28/11/2026). Único ajuste manual: em `get_trip_invite`, os campos da viagem são `string | null` (vêm nulos para convite inválido de não membro), mas o `gen types` marca como não nulos. Ao regenerar, reaplique o ajuste e os comentários do topo do arquivo, e rode `npx prettier --write src/types/database.ts`. Sem Docker, gere do remoto (comando remoto: pedir autorização): `npx supabase gen types --lang typescript --remote --schema public > src/types/database.ts`.

**Criação de viagem idempotente (`20261205000001_idempotent_create_trip.sql`, aplicada no projeto ligado em 28/11/2026):**

- `authenticated` tem GRANT de INSERT na coluna `id` de `trips`. A tela Nova viagem gera o `id` uma vez (`crypto.randomUUID()`) e o reenvia em toda tentativa (`createTrip` em `src/features/trips/trips-api.ts`).
- Reenvio com o mesmo id dá `23505 trips_pkey`. O cliente trata como "já criada": regrava os campos com os valores atuais (UPDATE por `id`) e segue para a capa. Se o UPDATE não acha a linha (id de viagem que o usuário não vê), é falha do tipo "server".
- `trips_enforce_creator_limit` ignora id já existente (deixa a pkey recusar), conferido depois da trava do perfil. Quem está em 200 viagens e reenvia a 200ª recebe 23505, não `too_many_trips`.
- RLS de INSERT inalterada; `id` sem GRANT de UPDATE; anon sem acesso. Testes em `supabase/tests/idempotent-trip.test.ts`.
- Compatível com o frontend antigo (sem `id`, vale o default). **Ordem de deploy:** aplicar a migration antes do frontend que envia `id` (senão o INSERT dá `42501 permission denied`).

## Lugares (`supabase/migrations/20261127000001_trip_places.sql`, aplicada)

| Tabela        | Campos principais                                                                                                                                                                                                                 | Regras                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip_places` | `name` (1–120), `category` (`food`/`attraction`/`museum`/`viewpoint`/`nature`/`shopping`/`nightlife`/`lodging`/`other`), `address`, `area`, `google_place_id`, `lat`/`lng` (juntos), `notes` (≤ 2000), `visited_at`, `created_by` | membro lê; owner/editor criam, editam e apagam; `trip_id`/`created_by` imutáveis; grants por coluna; até 500 por viagem (`too_many_places`); `google_place_id` único por viagem (`place_already_saved`); remover membro não é bloqueado |

- O trigger só aplica limite e duplicata para owner/editor, para que viewer e não membro não descubram pelo erro o que existe.
- `unique (id, trip_id)` prepara a FK composta do Roteiro (`place_id` com `ON DELETE SET NULL`).
- Busca no Google: `getPointsOfInterestService` (`src/lib/google-places.ts`); o nome e a categoria vêm da previsão do autocomplete e o `fetchFields` pede só campos Essentials (endereço, localização, componentes). Link do Maps com `buildGoogleMapsUrl`.
- Telas em `src/features/places` e rotas `lugares`, `lugares/novo`, `lugares/:placeId`. Cadernos com tela própria ficam em `IMPLEMENTED_NOTEBOOKS` (`trip-modules.ts`).

## Roteiro (`supabase/migrations/20261128000001_itinerary.sql`)

- `itinerary_items`: `day` (dentro de `start_date..end_date` ao criar ou trocar de dia, `itinerary_day_out_of_trip`), `starts_at_time`/`ends_at_time` (fim exige início; fim menor = termina no dia seguinte), `title` (1–120), `kind` (`activity`/`meal`/`transport`/`lodging`/`other`), `place_id` (FK composta para `trip_places`, `ON DELETE SET NULL (place_id)`), `location_text`, `booking_ref`, `notes`, `position`.
- Permissões iguais às de Lugares (membro lê; owner/editor escrevem; grants por coluna). Até 1000 itens por viagem (`too_many_itinerary_items`). Sem `position` no INSERT ou ao trocar de dia, o item vai para o fim do dia.
- Reordenar só pela RPC `reorder_itinerary_day(trip, day, ids[])`, com todos os ids do dia (`itinerary_reorder_mismatch` se a lista estiver desatualizada). Ordem de travas: itens do dia → `trips`, a mesma do UPDATE. Apagar a viagem ou um lugar durante uma edição ainda pode dar 40P01 (o cliente mostra `conflict`).
- Itens fora das datas atuais da viagem continuam existindo e aparecem num bloco à parte.
- Telas em `src/features/itinerary`; escrita compartilhada em `src/lib/supabase-write.ts` (`runWrite`) e `BackLink` em `src/components/back-link.tsx`.

## Diário (`supabase/migrations/20261129000001_journal.sql`)

- `journal_entries`: `day` (janela de ±1 ano da viagem, `journal_day_out_of_window`), `title` (≤ 120), `body` (1–10000), `photo_paths` (≤ 6, sempre `<trip_id>/<id>/<uuid>.<jpg|jpeg|png|webp>`), `created_by`. O `id` é gerado no cliente (criação idempotente: 23505 na pkey = já criada).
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

- `too_many_cover_uploads` é levantado dentro da política do Storage; o Storage API pode não repassar o `message`. O cliente trata a falha de upload genericamente e traduz o código se ele vier.
- `trip_members_guard_joint_household` agora filtra por `trip_id` (defesa em profundidade, sem mudança de comportamento).
- `handle_new_user`: sem `display_name`/`full_name`/`name` nos metadados, o nome é `Viajante` (antes era a parte do e-mail). Perfis existentes não mudam.
- `profiles.avatar_url`: o app não grava a coluna; o UPDATE dela foi revogado de `authenticated` (42501 `permission denied`). Quando houver avatar, criar o caminho de escrita (bucket próprio ou CHECK restrito ao host do Storage).
- Corrida entre apagar a viagem e `create_expense` pode dar 40P01 (mesmo risco aceito do Roteiro). Concorrência real dos novos limites só foi verificada pelo código (PGlite tem uma conexão).

## Conectar a um projeto Supabase (passo do usuário)

1. Criar o projeto no painel do Supabase.
2. Copiar `.env.example` para `.env.local` e preencher a URL e a anon key. Nunca usar a `service_role`.
3. Aplicar as migrations, o que exige autorização explícita: `npx supabase link --project-ref <ref>` e depois `npx supabase db push --remote` (no Supabase CLI 3 o `db push` sem `--remote` mira o banco local; confira antes com `--dry-run`).
4. Em Auth → URL Configuration, incluir `<origem>/entrar` nos redirects permitidos.
5. Regenerar os tipos com `npm run db:types` (banco local), ou com `--remote` no projeto ligado; depois, reaplicar o ajuste de `get_trip_invite` (ver "Tipos gerados").
