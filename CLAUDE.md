# Gato a Bordo (antigo Tripbook) — CLAUDE.md

> **Status:** interface + autenticação (e-mail/senha) + viagens reais (listar, criar com capa, detalhes) integradas ao Supabase, com migrations e RLS testadas em PGlite. Projeto Supabase real ligado (11 migrations aplicadas, até `20261202000001`; tempo real ativo e testado com duas abas; confirmação de pagamento ativa). A migration `20261202000001_settlement_confirmation.sql` (confirmação de acerto pelo recebedor) existe e foi testada em PGlite, mas **ainda não foi aplicada**. Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app mostra "Backend ainda não configurado". Convites por link (uso único, 7 dias) e a aba Pessoas (papéis, remover, sair) existem. O módulo financeiro existe (banco, motor de cálculo e telas: despesas, saldos, acertos, núcleos e orçamento), ainda sem Realtime. A aba Lugares existe (banco, busca no Google e telas). O Roteiro existe (banco, reordenação por RPC, horário estilo agenda e telas). O Diário existe (banco, fotos no bucket `trip-journal` e telas). Seções marcadas **(proposta)** ou **[A PREENCHER]** ainda não existem no código.

## Objetivo

O **Gato a Bordo** (nome do produto; antes "Tripbook") é um app web para planejar e acompanhar viagens em grupo: criar viagens, convidar participantes, registrar despesas, dividir custos entre os membros, acompanhar o orçamento e manter todos sincronizados em tempo real.

> **Nome:** o nome visível é "Gato a Bordo" (marca, títulos das abas, `index.html`, textos). Por dentro continua `tripbook`: pasta e pacote, o tipo `TripbookClient`, as chaves do navegador (`tripbook-theme`, `tripbook:pending-invite`, `tripbook-roteiro-dias:*`, mudar apagaria preferências salvas), o `utm_source=tripbook` do Unsplash (precisa bater com o nome do app registrado no Unsplash) e os nomes no banco (`tripbook.realtime_sent`, política "tripbook: …").

## Stack

- **Frontend:** React 19 + TypeScript 7 (`strict`, `noUncheckedIndexedAccess`) + Vite 8, alias `@/` → `src/`
- **Rotas:** React Router 8 (`createBrowserRouter`, importado de `react-router`)
- **UI:** Tailwind CSS v4 (sem `tailwind.config`; tokens em `src/index.css` via `@theme`) + componentes no padrão shadcn/ui (`components.json`), ícones lucide-react
- **Fontes:** DM Serif Display (títulos, serifada, só peso 400 normal e itálico), DM Sans (texto, variável) e DM Mono (datas, etiquetas, códigos de reserva e metadados; 400 e 500), self-hosted via `@fontsource`
- **Formulários:** React Hook Form + Zod 4 (`@hookform/resolvers`)
- **Backend:** Supabase via `@supabase/supabase-js` (Auth com PKCE, PostgreSQL com RLS, Storage). Realtime (broadcast privado por viagem) assina o canal `trip:<id>` no layout da viagem; ver "Tempo real". Cliente em `src/lib/supabase.ts`, criado só quando as variáveis existem (`isSupabaseConfigured`).
- **Testes:** Vitest 5 + Testing Library (jsdom) para o frontend; PGlite (Postgres 18 em WASM) com stub de `auth`/`storage` para migrations e RLS em `supabase/tests`. Playwright (e2e) ainda não instalado.
- **Qualidade:** oxlint (`.oxlintrc.json`) + Prettier com `prettier-plugin-tailwindcss`

## Estrutura do projeto

```
src/
  app/               # router (exporta `routes` para testes) e AppShell
  components/ui/     # componentes shadcn/ui (base do design system)
  components/        # componentes compostos do app (inclui layout/)
  features/auth/     # AuthProvider, useAuth, formulários, RequireAuth, traduções de erro
  features/trips/    # API, hooks (useTrips/useTrip), mapper, schema do formulário, capa
  features/trips/realtime/  # tempo real: canal por viagem, barramento de mudanças, hooks
  features/home/     # painel (logado) e apresentação (deslogado) do Início
  hooks/             # hooks compartilhados
  lib/               # supabase.ts, money.ts, dates.ts, safe-redirect.ts
  pages/             # páginas/rotas
  test/              # setup do Vitest e fakes (fake-auth)
  types/database.ts  # tipos do banco (hoje escritos à mão; regenerar com `npm run db:types`)
supabase/
  migrations/        # migrations SQL versionadas (todas aplicadas no projeto ligado)
  tests/             # harness PGlite + testes de RLS e Storage
docs/AI-TEAM.md      # documentação da equipe de agentes
.claude/             # agentes, skills, hooks e settings do Claude Code
```

## Convenções de código

- TypeScript estrito: sem `any`, `@ts-ignore` ou `as` para silenciar erros.
- Componentes em PascalCase, hooks `useXxx`, arquivos de componente `.tsx`, um componente exportado por arquivo.
- **Dinheiro em centavos (inteiro)**, no banco (`bigint`) e no código; formatação só na exibição (`Intl.NumberFormat`). Moeda em código ISO 4217.
- Datas no banco em `timestamptz`/`date`; conversão de fuso só na UI.
- Acesso ao Supabase centralizado em hooks/serviços por área (`features/<area>`), não espalhado em componentes.
- Toda UI que busca dados trata os estados carregando, erro, vazio e sucesso.
- Antes de criar componente, hook ou utilitário, procure um existente.
- Commits pequenos e descritivos (proposta: Conventional Commits).

## Comandos de desenvolvimento

| Script                 | Comando                                                         | Usado por                                                |
| ---------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `dev`                  | `vite` (http://localhost:5173)                                  | desenvolvimento                                          |
| `build`                | `tsc -b && vite build`                                          | release-check                                            |
| `typecheck`            | `tsc -b`                                                        | hook Stop, release-check                                 |
| `lint`                 | `oxlint`                                                        | hook Stop, release-check                                 |
| `format`               | `prettier --write .`                                            | habilita o hook de formatação                            |
| `format:check`         | `prettier --check .`                                            | release-check                                            |
| `preview`              | `vite preview`                                                  | validação do build                                       |
| `test`                 | `vitest run` (frontend + banco em PGlite)                       | skills, qa-engineer                                      |
| `test:watch`           | `vitest`                                                        | desenvolvimento                                          |
| `test:e2e` _(a criar)_ | Playwright                                                      | qa-engineer                                              |
| `db:types`             | `supabase gen types typescript --local > src/types/database.ts` | backend-engineer (exige o Supabase CLI e um banco local) |

Os hooks só executam scripts que existem; os marcados _(a criar)_ são ignorados até serem adicionados.

## Estratégia de testes

- **Unidade:** regras puras, principalmente cálculo de divisão de despesas, arredondamento de centavos e orçamento. Cobertura obrigatória para lógica financeira.
- **Integração:** componentes com formulários e hooks de dados (Supabase mockado ou local).
- **RLS:** testes SQL ou de integração com dois ou mais usuários (membro, não membro, viewer).
- **E2E:** fluxos críticos: cadastro/login, criar viagem, convidar, registrar e dividir despesa.
- Nenhuma tarefa é declarada concluída sem os comandos executados e o resultado real.

## Regras de segurança

- **RLS habilitado em todas as tabelas**, com políticas na mesma migration da tabela. Nunca desabilitar RLS nem usar `USING (true)` para contornar erros.
- `service_role` e segredos **nunca** no frontend, no repositório, em logs ou em mensagens. O cliente usa só `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
- `.env*` fora do git (exceto `.env.example`, sem valores reais). O Claude é bloqueado de ler `.env` pelo `deny` do `.claude/settings.json` e pelo hook PreToolUse `.claude/hooks/block-env.mjs` (Read, Grep, Bash e PowerShell; libera `.env.example` e comandos que só olham nomes, como `git check-ignore`).
- Funções `SECURITY DEFINER` com `SET search_path = ''` e verificação de `auth.uid()`.
- Buckets de Storage privados por padrão, com políticas por viagem.
- Comandos destrutivos ou remotos no banco (`db reset`, `db push`, `migration repair`, `psql`, `DROP`/`TRUNCATE`) exigem autorização explícita do usuário. O settings força confirmação nos comandos do CLI.
- Migrations aplicadas não são editadas; corrija com uma nova migration.

## Modelo de dados

### Implementado (`supabase/migrations/20261120000001…` e `…0002…`)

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
- **Tipos escritos à mão:** em `get_trip_invite`, os campos da viagem são `string | null` (vêm nulos para convite inválido de não membro). O `gen types` marca como não nulos; reaplicar o ajuste depois de `npm run db:types`.
- **Duplicação ao criar:** a criação de viagem e a de despesa (`create_expense`) não são idempotentes; um timeout seguido de reenvio pode duplicar. Uma solução é gerar o `id` no cliente (na despesa, passado à RPC).

### Lugares (`supabase/migrations/20261127000001_trip_places.sql`, aplicada)

| Tabela        | Campos principais                                                                                                                                                                                                                 | Regras                                                                                                                                                                                                                                  |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip_places` | `name` (1–120), `category` (`food`/`attraction`/`museum`/`viewpoint`/`nature`/`shopping`/`nightlife`/`lodging`/`other`), `address`, `area`, `google_place_id`, `lat`/`lng` (juntos), `notes` (≤ 2000), `visited_at`, `created_by` | membro lê; owner/editor criam, editam e apagam; `trip_id`/`created_by` imutáveis; grants por coluna; até 500 por viagem (`too_many_places`); `google_place_id` único por viagem (`place_already_saved`); remover membro não é bloqueado |

- O trigger só aplica limite e duplicata para owner/editor, para que viewer e não membro não descubram pelo erro o que existe.
- `unique (id, trip_id)` prepara a FK composta do Roteiro (`place_id` com `ON DELETE SET NULL`).
- Busca no Google: `getPointsOfInterestService` (`src/lib/google-places.ts`); o nome e a categoria vêm da previsão do autocomplete e o `fetchFields` pede só campos Essentials (endereço, localização, componentes). Link do Maps com `buildGoogleMapsUrl`.
- Telas em `src/features/places` e rotas `lugares`, `lugares/novo`, `lugares/:placeId`. Cadernos com tela própria ficam em `IMPLEMENTED_NOTEBOOKS` (`trip-modules.ts`).

### Roteiro (`supabase/migrations/20261128000001_itinerary.sql`)

- `itinerary_items`: `day` (dentro de `start_date..end_date` ao criar ou trocar de dia, `itinerary_day_out_of_trip`), `starts_at_time`/`ends_at_time` (fim exige início; fim menor = termina no dia seguinte), `title` (1–120), `kind` (`activity`/`meal`/`transport`/`lodging`/`other`), `place_id` (FK composta para `trip_places`, `ON DELETE SET NULL (place_id)`), `location_text`, `booking_ref`, `notes`, `position`.
- Permissões iguais às de Lugares (membro lê; owner/editor escrevem; grants por coluna). Até 1000 itens por viagem (`too_many_itinerary_items`). Sem `position` no INSERT ou ao trocar de dia, o item vai para o fim do dia.
- Reordenar só pela RPC `reorder_itinerary_day(trip, day, ids[])`, com todos os ids do dia (`itinerary_reorder_mismatch` se a lista estiver desatualizada). Ordem de travas: itens do dia → `trips`, a mesma do UPDATE. Apagar a viagem ou um lugar durante uma edição ainda pode dar 40P01 (o cliente mostra `conflict`).
- Itens fora das datas atuais da viagem continuam existindo e aparecem num bloco à parte.
- Telas em `src/features/itinerary`; escrita compartilhada em `src/lib/supabase-write.ts` (`runWrite`) e `BackLink` em `src/components/back-link.tsx`.

### Diário (`supabase/migrations/20261129000001_journal.sql`)

- `journal_entries`: `day` (janela de ±1 ano da viagem, `journal_day_out_of_window`), `title` (≤ 120), `body` (1–10000), `photo_paths` (≤ 6, sempre `<trip_id>/<id>/<uuid>.<jpg|jpeg|png|webp>`), `created_by`. O `id` é gerado no cliente (criação idempotente: 23505 na pkey = já criada).
- Permissões: qualquer membro (inclusive viewer) lê e cria; só o autor membro edita; autor membro ou owner apaga. Ex-membro mantém a autoria. Até 1000 entradas por viagem (limite do PostgREST).
- Bucket privado `trip-journal` (8 MB, jpeg/png/webp): upload só **depois** que a entrada existe e só pelo autor (evita sequestro de pasta), até 12 objetos por entrada (advisory lock por entrada); delete por autor, owner ou quem subiu (`coalesce(owner_id, owner::text)`); sem UPDATE.
- Fluxo do cliente: insert sem fotos → upload → update de `photo_paths`. Arquivos recém-enviados só são removidos em recusa definitiva, nunca em falha de rede. Apagar: listar a pasta, apagar a linha, remover os arquivos. URLs assinadas de 1 h, renovadas pelo hook `useJournalPhotoUrls`.
- Risco aceito: custo de Storage (até 1000 × 12 × 8 MB por viagem) e órfãos sem limpeza automática.
- **Leituras sem corte silencioso:** o PostgREST corta respostas em 1000 linhas. Listas de viagens, pessoas, grupos, despesas, acertos, lugares, roteiro e diário pedem `{ count: 'exact' }` e passam por `assertComplete` (`src/lib/incomplete-data.ts`), que lança `IncompleteDataError` ("dados incompletos") se `count` > linhas recebidas (sem `count`, 1000 linhas exatas também contam como corte). Nova lista que alimenta cálculo ou pode passar de 1000 deve usar o mesmo helper. `useAsyncResource` expõe o `error` original e `ErrorState` (prop `error`) mostra `INCOMPLETE_DATA_MESSAGE` nesse caso.
- **Imagens enviadas:** capa e fotos do diário passam por `sanitizeImage` (`src/lib/sanitize-image.ts`) antes do upload: confere os magic bytes contra o tipo declarado (JPEG/PNG/WebP) e recodifica via `createImageBitmap` + canvas (descarta EXIF/GPS, lado máximo 4000 px, JPEG 0,9), depois confere o limite de bytes (5 MB capa, 8 MB diário). Falha nunca envia o original. Se o navegador não codifica o tipo pedido (ex.: Safari com WebP), cai para JPEG (fundo branco) e a extensão segue o tipo real. A capa é sanitizada **antes** de criar a viagem: recusa devolve `cover_rejected` e nada é criado; falha só no upload mantém a viagem com aviso. No diário, a foto recusada vai em `failedPhotos`. Nos testes, `src/test/setup.ts` simula canvas e `src/test/fake-image.ts` cria arquivos com magic bytes válidos. Colagem (`clipboard-images.ts`) segue o mesmo caminho, pois valida no envio.
- Erros novos do banco traduzidos: `too_many_expenses`, `too_many_settlements`, `too_many_settlements_by_user`, `currency_locked`, `too_many_households` (`finance-errors.ts`), `too_many_trips` e `too_many_cover_uploads` (`trips-api.ts`). Não há tela de editar viagem ainda; `currency_locked` só tem mensagem.
- `signOut` e o evento `SIGNED_OUT` (sessão expirada, logout em outra aba) limpam o convite pendente (`clearPendingInvite`); `INITIAL_SESSION` sem sessão não limpa.
- Roteiro: ao criar ou mudar dia/horário, só o item salvo é encaixado na ordem cronológica (`planDayOrder`); "Ordenar por horário" ordena o dia inteiro.

### Endurecimento de segurança (`supabase/migrations/20261130000001_security_hardening.sql`, aplicada)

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

### Realtime (`supabase/migrations/20261201000001_realtime_broadcast.sql`, aplicada)

Broadcast com Authorization (canais privados), não `postgres_changes`. O banco só avisa; o cliente refaz a leitura pela API (com a RLS de sempre).

- **Contrato:** tópico `trip:<trip_id>` (uuid minúsculo), canal privado (`config: { private: true }`), evento `change`, payload exatamente `{ "table": "<tabela>", "op": "INSERT" | "UPDATE" | "DELETE" }`. Sem linha e sem ids. Só broadcast: presence não tem política (fica negada) e clientes não enviam mensagens (sem política de INSERT).
- **Tabelas que avisam:** `expenses`, `expense_splits`, `settlements`, `trip_households`, `trip_members`, `trip_places`, `itinerary_items` e `journal_entries`, por triggers `AFTER … FOR EACH STATEMENT` com transition tables (uma mensagem por viagem afetada). `trips` avisa por linha, só em UPDATE de título, destino, datas, moeda, orçamento ou capa, e em DELETE. Não avisam: `trip_invites` (só o owner pode saber dos convites), `profiles` e o INSERT de `trips`.
- **Financeiro:** `create_expense` manda `expenses/INSERT` + `expense_splits/INSERT`; `update_expense` manda `expenses/UPDATE` + `expense_splits/DELETE` + `expense_splits/INSERT`; apagar despesa manda `expenses/DELETE` + `expense_splits/DELETE`. A tela reage às duas tabelas.
- **Volume:** o mesmo (tópico, tabela, op) sai uma vez por transação (GUC local `tripbook.realtime_sent`). Reordenar um dia com 60 itens dá 1 mensagem, e um INSERT de 300 lugares num comando também. Apagar a viagem dá 1 por tabela filha com linhas, mais `trips/DELETE`. Apagar um lugar ligado ao Roteiro avisa também `itinerary_items/UPDATE`.
- **Autorização:** política SELECT em `realtime.messages` para `authenticated`, com `extension = 'broadcast'`, `messages.topic = realtime.topic()` e `realtime.topic()` igual a `'trip:' || id` de uma viagem de `private.my_trip_ids()`. anon, não membro e ex-membro não recebem.
- **Funções:** `private.realtime_notify_trip_rows()` e `private.realtime_notify_trip()` são os triggers. Elas são `SECURITY DEFINER` porque `realtime.send` é invoker e `authenticated` não grava em `realtime.messages`. Não checam `auth.uid()` porque não são chamáveis e também precisam avisar escritas do servidor. `private.realtime_broadcast_trip_change()` é invoker. EXECUTE revogado de `public`/`anon`/`authenticated` nas três. Fora do Supabase (sem `realtime.send`) os triggers não fazem nada.
- **Testes:** `supabase/tests/realtime.test.ts`, sobre um stub de `realtime` no harness (`messages` sem partições, `send` com o corpo da função real, `topic()` lendo a GUC). A autorização do servidor Realtime é simulada com SELECT como o usuário; o comportamento real do servidor ainda precisa ser conferido no Supabase local.
- **Risco residual:** o servidor confere a política ao entrar no canal e ao renovar o token. Um membro removido e ainda conectado continua recebendo avisos sem dados até reconectar, então o cliente deve sair do canal ao perder o acesso. O aviso revela aos membros quando e em que tabela houve escrita. `realtime.send` engole erros (WARNING): uma falha de envio não desfaz a escrita, só perde o aviso.
- **Guardas da migration:** sem `realtime.messages` (Postgres fora do Supabase), só `NOTICE` e nenhuma política. A migration falha com `realtime_topic_missing` se `realtime.messages` existir sem `realtime.topic()`, com `realtime_policy_already_exists` se a política do Tripbook já existir, e com `realtime_permissive_select_policy_exists` se houver outra política **permissiva** de SELECT ou ALL para `anon`/`authenticated`/`public` em `realtime.messages`. Permissivas somam por OR e abririam todos os tópicos privados. Políticas restritivas, de INSERT ou de outros papéis não bloqueiam.
- **Aplicar** (exige autorização do usuário): `npx supabase db push`.
- **Depois do push:**
  1. No painel, em Realtime → Settings, desligar "Allow public access" para exigir canais privados.
  2. Conferir as políticas e as tabelas da publicação:
     ```sql
     select policyname, permissive, cmd, roles, qual
     from pg_policies where schemaname = 'realtime' and tablename = 'messages';
     -- esperado: só "tripbook: trip members receive trip broadcasts" (PERMISSIVE, SELECT, {authenticated}),
     -- além de eventuais políticas restritivas ou de INSERT criadas de propósito
     select tablename from pg_publication_tables where pubname = 'supabase_realtime';
     -- esperado: sem expenses e sem settlements
     ```
  3. Quem criar no futuro outra política permissiva de leitura em `realtime.messages` reabre os tópicos; isso passa por revisão do `backend-engineer`.

### Conectar a um projeto Supabase (passo do usuário)

1. Criar o projeto no painel do Supabase.
2. Copiar `.env.example` para `.env.local` e preencher a URL e a anon key. Nunca usar a `service_role`.
3. Aplicar as migrations, o que exige autorização explícita: `npx supabase link --project-ref <ref>` e depois `npx supabase db push`.
4. Em Auth → URL Configuration, incluir `<origem>/entrar` nos redirects permitidos.
5. Regenerar os tipos com `npm run db:types`, ou com `--project-id` no projeto remoto.

### Módulo financeiro (banco, motor e telas implementados; tempo real via canal da viagem)

Nem toda despesa é dividida por pessoa: às vezes a divisão é **por casal** (ou outro núcleo, como uma família). O módulo financeiro precisa mostrar **quanto cada um deve ou tem a receber**.

Banco (`supabase/migrations/20261125000001_finance.sql`):

| Tabela / coluna             | Campos principais                                                                                                    | Regras                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `trip_households`           | `id`, `trip_id`, `name`, `kind` (`couple`/`family`)                                                                  | owner/editor gerenciam; casal tem no máximo 2 membros; nome único por viagem; até 50 por viagem (`too_many_households`)                                                                                                                                                                                                                                                                                                      |
| `trip_members.household_id` | FK composta para núcleo da mesma viagem (nullable)                                                                   | membro sem núcleo é núcleo de si mesmo; owner/editor alteram só essa coluna (trigger impede troca de `role` por esse caminho)                                                                                                                                                                                                                                                                                                |
| `expenses`                  | `paid_by`, `amount_cents` (≤ 10^12), `description`, `category`, `spent_on`, `split_mode`, `created_by`, `updated_by` | escrita **só** pelas RPCs `create_expense`/`update_expense` (owner/editor); membros leem; owner/editor apagam; até 1000 por viagem (`too_many_expenses`)                                                                                                                                                                                                                                                                     |
| `expense_splits`            | `expense_id`, `trip_id`, `user_id`, `amount_cents` (≥ 0), `shares` (só em `by_share`, ≤ 1000)                        | sempre por pessoa; até 100 partes; soma = total garantida por constraint trigger deferred; `equal` com diferença ≤ 1 centavo                                                                                                                                                                                                                                                                                                 |
| `settlements`               | `from_user_id`, `to_user_id`, `amount_cents` (≤ 10^12), `paid_at`, `created_by`, `confirmed_at`, `confirmed_by`      | registram owner/editor ou o próprio `from_user_id`; nasce **confirmado** só se quem registra é o recebedor, senão **pendente** (trigger; `confirmed_*` sem grant); confirma pela RPC `confirm_settlement`; owner/editor apagam qualquer um; quem criou ou **quem recebe** ("não recebi") só apagam **pendente** (confirmação é definitiva); sem UPDATE direto; até 1000 por viagem e 200 por `created_by` (pendentes contam) |

- Remover membro (ou ele sair) com despesas, partes ou acertos é bloqueado com `member_has_finance`.
- Tempo real por Broadcast privado (ver "Realtime"). A migration `20261201000001` tira `expenses` e `settlements` da publicação `supabase_realtime`, porque o DELETE do `postgres_changes` não passa pela RLS e vazava ids. Toda mudança de partes atualiza `expenses.updated_at` e também avisa `expense_splits`.
- Capa do Unsplash (migration `20261126000001`): `trips.cover_url` (só `https://images.unsplash.com/`), `cover_credit_name`, `cover_credit_url` (só `https://unsplash.com/`); uma fonte de capa só (`cover_path` ou `cover_url`). Hotlink e crédito obrigatórios pelas diretrizes do Unsplash.
- **Risco aceito:** `VITE_UNSPLASH_ACCESS_KEY` e `VITE_GOOGLE_MAPS_API_KEY` vão no bundle. A do Google precisa de restrição por referrer e por API; a do Unsplash pode ter a cota esgotada por terceiros (evolução: proxy numa Edge Function).
- **Confirmação de acerto** (`supabase/migrations/20261202000001_settlement_confirmation.sql`, aplicada): resolve o antigo risco aceito de um leitor registrar "paguei X a Y" e mudar o saldo sozinho. `confirmed_at`/`confirmed_by` andam juntos (CHECK `settlements_confirmation_pair`; `confirmed_by` FK `profiles` `ON DELETE RESTRICT`). O backfill confirmou todas as linhas antigas (`confirmed_at = created_at`, `confirmed_by = to_user_id`), então nenhum saldo mudou. `confirm_settlement(p_settlement_id uuid) returns void` (`SECURITY DEFINER`, só `authenticated`) aceita o `to_user_id` membro, ou o owner quando o recebedor não é mais membro e o owner não é o pagador (`from_user_id`) do acerto. Erros: `not_authenticated` (42501), `settlement_not_found` (P0001, também para não membro), `not_settlement_recipient` (42501), `settlement_already_confirmed` (P0001). Travas: `trips` (KEY SHARE) → acerto (FOR UPDATE) → `trip_members` (SHARE), a mesma ordem do DELETE de viagem em cascata. "Não recebi" = apagar o acerto **pendente**. A política de DELETE foi recriada na mesma migration: owner/editor apagam pendente ou confirmado (correção de erro); recebedor e quem criou só apagam enquanto `confirmed_at is null`. Os acertos antigos ficaram confirmados no backfill, então passam a seguir a regra: só owner/editor os apagam. A confirmação avisa `settlements/UPDATE` no Realtime. Testes em `supabase/tests/settlement-confirmation.test.ts`.
- **Decisão de produto:** acerto pendente **não entra no saldo** nem nas sugestões; o motor do cliente considera só `confirmed_at` preenchido. O banco guarda o estado e não recalcula saldos.
- **Ordem de deploy obrigatória:** aplicar a migration `20261202000001` (`npx supabase db push`, com autorização) **antes** de publicar o frontend que lê `confirmed_at`/`confirmed_by` ou chama `confirm_settlement`. Antes disso o Financeiro quebra (o SELECT pede colunas que não existem). Depois do push, regenerar os tipos.
- **Pendência latente:** quando o owner confirma por um recebedor que saiu, o motor do cliente recusa o snapshot (`settlement_not_member`), porque o recebedor não está entre os membros. Hoje isso não acontece: `member_has_finance` e a FK composta `settlements_to_member_fkey` impedem a saída de quem tem acerto. Precisa ser resolvido antes de permitir a saída de membro com histórico financeiro.
- `create_expense`/`update_expense` releem o papel com `FOR SHARE` depois de travar a despesa. A concorrência real dessas travas só foi verificada pelo código da função (o PGlite tem uma conexão só); falta o teste com duas conexões no Postgres local do Supabase CLI.
- Despesa paga por viewer é permitida (`paid_by` só precisa ser membro). Decisão de produto pode revisar.

Motor (`src/features/finance`):

- `splitExpense` e `buildExpenseSplitsPayload` montam as partes ao criar ou editar (o payload é exatamente o `p_splits` das RPCs; teste de contrato em `supabase/tests/finance-contract.test.ts`).
- `computeBalancesFromStored` calcula os saldos a partir das partes **gravadas** (fonte de verdade), nunca redividindo. Recusa ids repetidos de despesa ou acerto. Despesas e partes devem vir de uma leitura consistente (um único SELECT com embed `expenses?select=*,expense_splits(*)`, ou RPC/view).
- Limites iguais aos do banco em `cents.ts`: `MAX_CENTS` (10^12), `MAX_SPLITS` (100), `MAX_SHARES` (1000).
- Uma sugestão de acerto pode passar de `MAX_CENTS`; ao registrar, fatie com `chunkSettlementAmount`.

Telas e dados (`src/features/finance/data` e `src/features/finance/ui`):

- Rotas: `/viagens/:tripId/financeiro` (visão geral), `financeiro/nova` e `financeiro/despesas/:expenseId` (formulário de despesa).
- `useTripFinance` lê o snapshot (membros com núcleo, núcleos, despesas com partes num único SELECT com embed, acertos) em 4 leituras paralelas e deriva saldos e sugestões pelo motor. Se o motor recusar por inconsistência transitória entre as leituras, refaz a busca uma vez antes de mostrar o erro.
- O formulário divide só pelo motor (`splitExpense` na prévia, `buildExpenseSplitsPayload` no envio). O atalho de casal/família só marca os membros.
- Acerto digitado é limitado a `MAX_CENTS`; só o valor sugerido pelo motor, sem alteração, pode passar disso e é fatiado (no máximo 10 fatias).
- Registrar pagamento a partir da visão por núcleo pede quem pagou e quem recebeu dentro dos núcleos (o acerto é sempre entre duas pessoas).
- Tempo real: a tela recarrega sozinha quando outra pessoa altera despesas, acertos, núcleos ou membros (ver "Tempo real"); depois de cada escrita própria continua recarregando. Erros do banco são traduzidos em `finance-errors.ts`.
- **Gráficos** ("Para onde foi o dinheiro", `SpendingChartsSection`, depois da lista de despesas; some sem despesas): por categoria ("Grupo" / "Minha parte") e "Pagou × consumiu" por pessoa (só com mais de um membro). Agregações puras em `src/features/finance/charts.ts` (`categoryBreakdown` com percentuais pelo `largestRemainder` do motor e "<1%"; `personFlows` sobre `paidCents`/`owedCents` do motor, sem redividir) e SVG à mão em `src/features/finance/ui/charts/`. **Sem biblioteca de gráficos e sem consulta nova**: só o snapshot de `useTripFinance`, então acompanham o tempo real. Regras: cada gráfico é um `ChartFigure` (`figure` + `figcaption` com `h4` + `details` "Ver como tabela" com números em DM Mono); valores sempre escritos, sem tooltip; barras por token com 3:1 contra o card nos dois modos (`primary-ink` e `lagoon-ink`, nunca `primary`/`lagoon`, que dão 2,61 e 2,22 no claro). "Pagou × consumiu" é só despesas (não considera acertos), por isso pode diferir dos saldos. O gráfico por dia foi removido a pedido do produto.
- **Confirmação de pagamento** (frontend; exige a migration `20261202000001`): o cliente nunca envia `confirmed_*`; o banco confirma sozinho quando quem registra é o recebedor (`to_user_id` = usuário), senão o acerto fica pendente. `SettlementView.pending` = `confirmed_at` nulo.
  - Seção "Aguardando confirmação" (`pending-settlements-section.tsx`), só quando há pendente: quem pagou, para quem, valor, data em DM Mono. O recebedor (ou o owner, se o recebedor saiu da viagem) vê "Confirmar recebimento" (`confirmSettlement`, RPC `confirm_settlement`) e "Não recebi" (diálogo avisando que o registro será apagado; apaga o acerto). Os demais veem "aguardando <nome>" (ou "o dono da viagem"); quem pagou ou edita ainda pode apagar o registro. "Pagamentos registrados" lista só os confirmados.
  - Ao registrar um pagamento para outra pessoa, o aviso (aria-live) diz "Fica pendente até <nome> confirmar". Quando o recebedor registra, já é confirmado.
  - Na sugestão "Quem paga quem", um pendente com o mesmo de→para marca "aguardando confirmação de <nome>"; a sugestão não some (os saldos só contam confirmados). O aviso mostra o valor pendente: se a soma dos pendentes cobre a sugestão, "Registrar pagamento" fica `aria-disabled` com a explicação; se cobre em parte, o diálogo abre com a diferença. Depois de confirmado, só owner/editor apagam (pendente: recebedor, criador e owner/editor).
  - Foco: ao confirmar ou apagar o último item, o foco vai para "Pagamentos registrados" (ou, se sobrou pendente, para "Aguardando confirmação"). Erros novos em `finance-errors.ts`: `settlement_not_found`, `not_settlement_recipient`, `settlement_already_confirmed`.

Regras de cálculo:

- **Saldo** = total pago − total devido + acertos pagos − acertos recebidos. Saldo positivo significa ter a receber; negativo, dever.
  - Exemplo: A deve R$ 50 e paga R$ 50 a B. O saldo de A vai de −5000 para 0 (soma o acerto pago), e o de B vai de +5000 para 0 (subtrai o acerto recebido).
  - A versão anterior deste documento tinha os sinais dos acertos invertidos; o motor implementa a fórmula correta e a testa. A soma de todos os saldos da viagem é sempre zero (invariante, que deve ser testado).
  - **Acertos pendentes não contam.** `computeBalancesFromStored` ignora acertos com `pending: true` (continuam validados quanto a valor, id repetido e pagador = recebedor, mas não quanto a ser membro, porque o recebedor pode ter saído); só entram no saldo depois de confirmados. `pendingSettlements`/`confirmedSettlements`/`findPendingFor` (`settlements.ts`) separam a lista e casam um pendente com uma sugestão. Sem o campo `pending`, o acerto conta como confirmado (linhas antigas já vêm confirmadas).
- **Divisão por casal (decidido): o casal vale 2 cotas, 1 por pessoa.** Escolher um casal numa despesa é um atalho que inclui os dois membros como participantes. O cálculo continua por pessoa, então a despesa não precisa de um modo de divisão próprio para casal e o banco guarda só partes individuais. O núcleo serve para **agrupar**: o saldo do casal é a soma dos saldos dos membros, e o casal pode receber uma sugestão de acerto consolidada.
  - Exemplo: R$ 300,00 entre um casal (A, B) e uma pessoa (C) dá 3 cotas de R$ 100,00. A e B devem R$ 100,00 cada, e o casal deve R$ 200,00 no total.
- **Centavos:** tudo em inteiros. O resto da divisão (ex.: R$ 100,00 / 3) é distribuído 1 centavo por vez em ordem estável (por `id`), para que o resultado seja determinístico.
- **Sugestão de acertos:** calcular "quem paga quem" a partir dos saldos com um algoritmo guloso (maior devedor ↔ maior credor), que usa **no máximo n−1 transferências**. Não garante o mínimo absoluto, que é um problema NP-difícil. Duas visões: por pessoa e por núcleo (sem transferências dentro do casal). É só exibição até alguém registrar um `settlement`.
- O cálculo é **lógica pura e isolada** (ex.: `src/features/finance/balances.ts`), com testes unitários obrigatórios antes de qualquer UI. O banco valida as somas; a UI nunca é a única barreira.

**Decisões do módulo financeiro:**

1. **Cotas do casal:** decidido pelo produto, 2 cotas (1 por pessoa).
2. **Exibição do saldo:** por pessoa **e** por casal. Padrão adotado pelo coordenador; o produto pode revisar.
3. **Quem paga:** uma pessoa ou a **conta conjunta** de um núcleo (`expenses.paid_by_household_id`, decidido pelo produto). Na conjunta, o valor pago é dividido igualmente entre os membros atuais do núcleo (resto 1 a 1 por `user_id`); por isso a composição de um núcleo com despesa conjunta fica travada (`household_has_joint_expenses`), e remover membro dele dá `member_has_finance`. Erros novos: `household_not_found`, `paid_by_not_in_household`.
4. **Núcleo:** fixo na viagem (`trip_members.household_id`); não varia por despesa. Padrão adotado; o produto pode revisar.
5. **Moeda:** uma moeda por viagem (`trips.currency`); sem conversão de câmbio. A moeda fica travada quando a viagem tem despesa ou acerto (`currency_locked`).
6. **Quem calcula:** o cliente calcula as partes com o motor puro (`src/features/finance`). O servidor não recalcula, só valida: soma igual ao total, participantes membros, partes não negativas.

### Tempo real (frontend, `src/features/trips/realtime`)

Contrato com o backend: canal privado `trip:<tripId>` (`channel(topic, { config: { private: true } })`), evento broadcast `change` com payload `{ table, op }` sem dados. O cliente só usa `table` (validado como string) para decidir o que recarregar.

- `useTripRealtime(tripId)` é montado uma vez no `TripLayout` e mantém uma assinatura por viagem (`acquireTripChannel`, com contagem de referências; o último `release` faz `removeChannel`). Sem sessão, sem backend ou na rota `/viagens/exemplo`, não assina. Antes de assinar chama `realtime.setAuth()` (sem argumento: usa o token da sessão) e repete a chamada em `SIGNED_IN`/`TOKEN_REFRESHED`, fora do callback do Auth.
- Os cadernos reagem por `useTripTableRefresh(tripId, TRIP_TABLES.<caderno>)`, que devolve a opção `subscribe` do `useAsyncResource`. O mapa tabela -> caderno está em `trip-change-bus.ts` (`TRIP_TABLES`): Financeiro (`expenses`, `expense_splits`, `settlements`, `trip_households`, `trip_members`), Lugares, Roteiro, Diário, Pessoas (`trip_members`; `trip_invites` não é anunciada, então a lista de convites pendentes só atualiza nas ações do próprio dono) e o cabeçalho (`useTrip`: `trips`, `trip_members`). O id da viagem é normalizado com `toLowerCase` no barramento. Se o backend mudar nomes de tabela no payload, ajuste só esse mapa.
- Recarga silenciosa: `useAsyncResource` ganhou `refetchSilently` (segundo argumento do `subscribe`). Os dados atuais ficam na tela (sem skeleton, sem perder foco, rolagem ou formulário), respostas obsoletas são descartadas e, se a recarga em segundo plano falhar, os dados continuam (o erro vai só para `reportError`). Os formulários usam `defaultValues`, então uma recarga nunca sobrescreve o que a pessoa digita.
- Coalescência por assinante: 400 ms sem novas mudanças (`COALESCE_MS`), com teto de 2 s (`COALESCE_MAX_MS`) para rajadas como reordenar o roteiro.
- Escrita própria: o broadcast da própria escrita provoca uma recarga extra (silenciosa, sem piscar); aceito em vez de filtrar por autor, já que o payload não traz dados.
- Reconexão: depois de `CHANNEL_ERROR`/`TIMED_OUT` o supabase-js religa sozinho e o próximo `SUBSCRIBED` recarrega todos os cadernos abertos. `CLOSED` é terminal no realtime-js: o canal é removido, o Realtime reautenticado e o canal reaberto com espera crescente (1 s, 2 s, 4 s... até 30 s), recarregando ao voltar. Reabrir um tópico espera a remoção anterior terminar (o supabase-js reaproveitaria o canal que ainda está saindo). Aba escondida por 30 s ou mais recarrega tudo ao voltar. Não há recarga extra na primeira conexão. A renovação explícita do token em `SIGNED_IN`/`TOKEN_REFRESHED` é redundante com o supabase-js e fica só como garantia.
- Indicador (`RealtimeIndicator`, ao lado das datas no cabeçalho): ao vivo = ponto `lagoon` com texto só para leitor de tela; reconectando = ponto `terracotta-deco` com "Reconectando…" visível (`role="status"`); conectando = nada.
- Aviso de edição concorrente: só na despesa (`ExpenseChangedNotice`, compara `updated_at` com o da abertura). Lugares, Roteiro e Diário não expõem versão no cliente, então não avisam; se o item for apagado por outra pessoa, a tela mostra "não encontrada" no lugar do formulário.
- Recargas silenciosas nunca trocam a tela por erro: se falharem, os dados atuais ficam. Exceções: só vale se o estado atual for `ready` do mesmo escopo; erros de autenticação (401, PGRST30x, JWT) e 3 falhas seguidas (`MAX_SILENT_FAILURES`) são mostrados. No Financeiro, dados que o motor recusa numa recarga silenciosa contam como falha silenciosa (o snapshot anterior continua; `load` recebe `{ silent }`).
- Risco de amplificação: cada broadcast de um caderno aberto vira uma recarga (várias leituras no Financeiro) por cliente conectado; a coalescência (400 ms, teto de 2 s) limita a taxa, mas um grupo grande escrevendo muito multiplica as leituras.
- Testes: `src/test/fake-realtime.ts` (canal e cliente falsos); `realtime-refresh.test.tsx` cobre tópico privado, filtro por tabela, coalescência, sem skeleton, reconexão, limpeza (StrictMode) e ausência de assinatura no exemplo/sem configuração. Não testado em navegador nem contra um Realtime real (depende da migration do backend).

## Design system

- **Direção:** "Modern Travel Journal". Papel quente (`#F5F0E8`), lavanda como marca, lagoa e terracota como apoio, títulos serifados grandes, cards brancos discretos, gatinhos e ícones desenhados à mão (SVG) só em momentos de pausa. Evitar aparência de painel administrativo (grades de KPIs, tabelas, ícones em quadrados coloridos). Referência visual aprovada: HTMLs de design (Travel-journal, Gatos-aplicados); os dados dessas telas eram exemplos, não copiar.
- **Tokens:** variáveis CSS em `src/index.css` (`:root` e `.dark`) expostas ao Tailwind v4 por `@theme inline`. Cores: `background` (papel), `foreground` (tinta), `card`, `secondary` (areia), `muted`, `accent`, `border`, `input`, `destructive`. Lavanda: `primary` é só **fundo** (botões, seleção, preenchimentos) com `primary-foreground`; como **texto, ícone ou borda de foco** use `primary-ink` (`text-primary-ink`; `ring` já usa o tom escuro); `primary-soft` é o fundo de destaque. Lagoa: `lagoon` (decorativo) e `lagoon-ink` (texto). Terracota: `terracotta` (texto/ícone), `terracotta-soft` (fundo) e `terracotta-deco` (decorativo: gradientes, bordas suaves). `tape` (fita, só enfeite), `frame` (moldura de foto), `nav` (fundo do menu e da sidebar), `scrim`/`scrim-foreground` (fundo escuro sobre fotos e atrás de diálogos, escuro nos dois modos; nunca use `foreground` como fundo de overlay). `lagoon`, `terracotta-deco` e `tape` não são texto. `ochre`, `clay` e `plum` foram removidos. `.shadow-paper` é a sombra de recorte (`--shadow-color`; no escuro, mais forte e sobre borda). Escuro não é inversão: fundo `#191A22`, cartão `#252731`, lavanda clara `#BDAAEF`.
- **Modo escuro:** classe `.dark` no `<html>` (`@custom-variant dark`), com `color-scheme` coerente. Preferência `light` | `dark` | `system` (padrão) em `localStorage` (`tripbook-theme`, com try/catch). Sem flash: script inline em `index.html` (sem CSP no projeto; se um CSP for adicionado, o script precisa de hash ou nonce) mantém em sincronia a chave e as cores de `src/features/theme/theme.ts` (`#F5F0E8` / `#191A22`). `ThemeProvider` (montado no `AppShell`), `useTheme` e `ThemeToggle` ficam em `src/features/theme`. O botão lua/sol aparece **só no Início (`/`)**; nas demais rotas a troca é pelo campo "Aparência" da página Conta. O `aria-label` diz a ação ("Ativar modo escuro"/"Ativar modo claro"). O `<meta name="theme-color">` acompanha o tema. A troca anima cores por ~200 ms (classe `theme-transition` no `<html>`, só após o carregamento inicial; desligada com `prefers-reduced-motion`).
- **Grão de papel:** `body::before` com ruído `feTurbulence` (data URI, sem imagem externa, estático), 4% no claro e 5% no escuro (`--paper-grain`); some com `prefers-reduced-transparency: reduce`.
- **Contraste (calculado, WCAG 2.1):** todo texto usado passa de 4,5:1 nos dois modos (papel = `background`).
  - Claro: `foreground` 12,41 (papel) / 14,08 (card) / 10,67 (areia); `muted-foreground` 5,82 / 6,61 / 5,01 (areia) / 5,43 (`muted`) / 5,29 (`accent`); `primary-ink` 5,21 / 5,91 / 4,85 (`primary-soft`); `primary-foreground` sobre `primary` 5,40; `terracotta` 4,98 / 5,65 / 4,56 (`terracotta-soft`); `lagoon-ink` 5,17 / 5,86; `destructive` 5,68 / 6,44; `destructive-foreground` sobre `destructive` 6,44.
  - Escuro: `foreground` 15,27 / 13,10 / 11,34 (`secondary`); `muted-foreground` 8,43 / 7,23 / 6,26 (`secondary`) / 6,82 (`muted`); `primary-ink` 8,38 / 7,19 / 6,09 (`primary-soft`); `primary-foreground` sobre `primary` 8,38; `terracotta` 8,35 / 7,16 / 6,49 (`terracotta-soft`); `lagoon-ink` 8,83 / 7,57; `destructive` 7,07 / 6,06; `destructive-foreground` sobre `destructive` 7,07.
  - **Não use** `primary-ink`, `lagoon-ink` ou `terracotta` como texto sobre `secondary` (areia) no modo claro: 4,48 / 4,44 / 4,29. O ring de foco (`#6B55B0`) tem 5,21 sobre o papel. `primary` (lavanda) sobre o papel tem só 2,30 (preenchimento, nunca texto); bordas e `input` são suaves por decisão de design, o rótulo e o foco visível carregam a identificação.
  - Recalcule ao mudar qualquer token (razão WCAG de cada par texto/fundo).
- **Tipografia:** `font-serif` (DM Serif Display, só peso 400; `font-synthesis-weight: none` evita negrito falso, então não use `font-medium`/`font-semibold` em texto serifado) em h1–h3 e citações curtas, e em itálico onde antes havia texto à mão; `font-sans` (DM Sans) no texto, inclusive no corpo das memórias do Diário (a serifada é de título e cansa em parágrafo longo); `font-mono` (DM Mono) em **metadados**: datas e períodos, horários do roteiro, códigos de reserva, `Badge`, `LuggageTag`, rodapé de entrada do diário, canhoto do bilhete e resumos ("3 itens"). Rótulos de seção (`.eyebrow`, `SectionHeading`) ficam em DM Sans caixa alta: a regra é "dado = mono, rótulo de seção = sans". Use `font-medium` (500) no mono, nunca `font-semibold` (só há 400 e 500). A Caveat (`font-hand`) foi removida.
- **Componentes base** (`src/components/ui`, padrão shadcn, um export por arquivo): `Button` (com `asChild` para links), `Card`, `Badge`, `Separator`, `Skeleton`, `Input`, `Label`, `NativeSelect`, `Textarea`.
- **Componentes compostos:** `CoverImage` (foto ou placeholder ilustrado), `PhotoFrame` (moldura de foto; `featured` gira ±1–2° e cola a fita), `EmptyState` (aceita `h1` quando é o conteúdo da página), `ErrorState`, `SectionHeading`, `Brand`, `PageContainer`, `PageHeader`, `FormField` (rótulo, dica e erro ligados por `aria-describedby`), `FormAlert`.
- **Componentes gráficos do diário** (`src/components`, um export por arquivo, tokens apenas, decorativos com `aria-hidden`): `TicketCard` (bilhete: capa em cima, corpo, picote tracejado e canhoto lateral opcional; o `Link` do corpo se estende com `after:inset-0`), `Stamp` (carimbo: círculo de borda dupla lavanda, DM Mono caixa alta, rotação de -12°; sempre `aria-hidden`, então o texto também precisa existir em outro lugar acessível), `LuggageTag` (etiqueta de bagagem: pílula com furo e texto DM Mono; mantém o texto legível), `PhotoFrame` (polaroid; `caption` opcional em DM Serif Display itálico; fita `bg-tape`). Onde usar: `TripCard` (`variant="ticket"` = `TicketCard` + `Stamp` do destino + canhoto calculado das datas por `tripStub`: faltam N dias, dia X de N, ou duração; `variant="mini"` para a coleção do Início), `LuggageTag` nas datas do cabeçalho da viagem e no código de reserva do Roteiro (ao lado do botão Copiar), polaroid com fita na capa da viagem e na foto de destaque do Diário. Uso pontual: um enfeite por card, nunca em listas densas nem no Financeiro.
- **Componentes de domínio:** `BackendNotConfigured` (`full`/`compact`), `NewTripLink`, `CoverPicker`, `TripCard`, `ConfirmDialog`, `ThemeToggle`, `Illustration` (`src/components/illustration.tsx`).
- **Hooks e utilitários compartilhados:** `useAsyncResource` (busca com descarte de respostas obsoletas), `useDocumentTitle`, `reportError` (console só em dev; nunca tokens nem dados pessoais), `getSafeRedirect`, `parseMoneyToCents`/`formatCents`/`currencyFractionDigits`/`centsToInput`, `tripDateWindow` (janela de ±1 ano das despesas e acertos), `useConfirmAction` (`src/hooks`, ação com diálogo de confirmação).
- **Escala de raios e espaçamento:** raios vêm de `--radius` (0,75 rem): `rounded-xs` fotos/polaroid, `rounded-md` botões de ícone e links com foco, `rounded-xl` itens de lista e cartões internos (roteiro, fichas, mini cards), `rounded-2xl` cartões de destaque (bilhete, diário, cartões de ideia), `rounded-full` botões, pílulas e barras. Espaçamento: 4/8/12/16/20 px para dentro de cartões (`p-4 sm:p-5`), `gap-3`/`gap-4` entre itens de lista, `space-y-5` entre dias, `space-y-8`/`space-y-12` entre blocos de tela, `mt-16 sm:mt-20` entre seções do Início. Estados: hover muda a borda ou o fundo (`hover:bg-accent`, `hover:border-input`); `active` escurece um passo (`active:bg-accent/70`, `bg-primary/80`) ou desce 1 px em cards clicáveis (`motion-safe:active:translate-y-px`); foco visível é o anel `ring` (lavanda escura) global, com `has-[a:focus-visible]` nos cards inteiros clicáveis; `disabled` é `opacity-50` sem eventos de ponteiro.
- **Roteiro:** cada dia é recolhível (o título é um botão com chevron e `aria-expanded`; o resumo "N itens" / "Nada planejado" fica sempre visível e descreve o botão). Abre por padrão o dia de hoje (viagem em andamento) ou o primeiro com itens; a escolha fica em `sessionStorage` por viagem (`tripbook-roteiro-dias:<id>`, com try/catch; `itinerary-open-days.ts`). A linha do tempo usa pontos `lagoon` e horários em DM Mono.
- **Início logado:** data em DM Mono, próxima viagem como bilhete e "Sua coleção" (mini cards das demais viagens reais, até 6; some sem outras). "Memória recente" **não** foi feita: exigiria nova busca do diário. A Visão geral não mostra barra de orçamento: o total gasto só existe no Financeiro (sem nova busca).
- **Layout:** `AppShell` reúne sidebar (lg+), header e menu inferior (mobile). Os itens de navegação vêm de `nav-items.ts`, fonte única dos dois menus.
- **Cabeçalho da viagem:** os cadernos (Visão geral, Financeiro, Roteiro, Lugares, Diário, Pessoas, de `TRIP_MODULES`) não são mais uma fileira de abas. `NotebookSwitcher` (`src/features/trips/notebook-switcher.tsx`) é um botão-pílula "Caderno: <atual>" (DM Sans, alvo ≥ 44px, `aria-expanded`/`aria-controls`) que abre uma lista de links com `aria-current="page"` no atual. Esc fecha e devolve o foco ao botão, clique fora fecha, ArrowDown no botão abre e setas/Home/End percorrem a lista; fecha ao navegar. O caderno atual vem do primeiro segmento da rota, então subrotas (`financeiro/nova`) mantêm o caderno. Os testes abrem a lista antes de procurar os links (`expectCurrentNotebook` em `router.test.tsx`).
- **Regras:**
  - Use tokens; não use cores ou espaçamentos hardcoded.
  - Alvos de toque ≥ 44px (`min-h-11`).
  - Fonte da verdade visual: arquivo do Figma **[A PREENCHER: link]**. Os valores vêm do Figma via `figma-specialist`, nunca estimados.
  - Mobile-first; verificar em 375, 768 e 1280px; WCAG 2.1 AA.
  - Enfeites: um por card (fita OU carimbo, nunca os dois); foto girada só no destaque (primeira entrada do dia, capa da viagem); valores sempre com sinal e palavra, não só cor; grade de fotos do Diário: 1 (moldura), 2, 3 (1+2) ou mosaico de 4 com "+N".
  - **Ilustrações e regra dos gatos:** 16 SVGs vetorizados (9 `gato-*` e 7 `icone-*`) em `design/svg`, convertidos por `node scripts/generate-illustrations.mjs` em módulos `{ viewBox, d }` em `src/components/illustrations/` (gerados; não edite, rode o script depois de mudar os SVGs; `registry.ts` traz nomes, proporções e loaders). `Illustration` (prop `name` tipada) carrega o desenho por import dinâmico, pinta com `currentColor`, é `aria-hidden` e reserva o espaço pela proporção. Um gato por tela, só em momentos de pausa (estado vazio, 404, convite, entrar/criar conta, carregando viagem); nunca em listas, ao lado de valores ou como única informação. Entram por `EmptyState` (prop `illustration`). Exceção aprovada: o Início deslogado mostra o `gato-chapeu-mala` com um `Stamp` ("Próxima parada") no lugar do antigo espaço para fotografia, e o cartão "O que fez você sorrir hoje?" do Diário usa o `gato-camera` (fundo `primary-soft`, só com o diário já preenchido). Mapa: Viagens/Início vazios `gato-chapeu-mala`; Roteiro `gato-mochila-mapa`; Diário `gato-camera`; Lugares `gato-globo`; Financeiro sem despesas `gato-dormindo-mala`; convite `gato-passaporte`; Entrar/Criar conta `gato-praia-coco`; 404 `gato-placas`; carregando viagem `gato-janela-aviao`. Ícones nas fichas da Visão geral: `icone-mapa` (Roteiro), `icone-camera` (Diário), `icone-farol` (Lugares). Sobram `icone-cidade`, `icone-igreja`, `icone-montanha`, `icone-praia` (ainda sem uso).
  - Fotos com texto por cima usam `scrim`; superfícies novas precisam ser conferidas nos dois modos.
- **Dados de exemplo:** só a rota `/viagens/exemplo` (`features/trips/example-trip.ts`), sempre com o banner "Pré-visualização de layout". Nada de dados fictícios fora dela.

## Como os agentes trabalham juntos

O agente principal é o **coordenador**: entende o pedido, planeja, delega, integra os resultados e responde pelo resultado final. Os especialistas ficam em `.claude/agents/` e os fluxos em `.claude/skills/`. Detalhes em `docs/AI-TEAM.md`.

## DELEGAÇÃO DE TAREFAS

| Tipo de tarefa                      | Agente                      |
| ----------------------------------- | --------------------------- |
| Interface, componentes, React       | `frontend-developer`        |
| Banco de dados, SQL, RLS, Supabase  | `backend-engineer`          |
| Erros, exceções, falhas             | `debugger`                  |
| Referências visuais, arquivos Figma | `figma-specialist`          |
| Revisão independente                | `code-reviewer` (read-only) |
| Validação funcional                 | `qa-engineer`               |

Regras:

1. **O coordenador integra.** Ele divide o trabalho, passa a cada agente objetivo, arquivos, critérios de aceite e decisões já tomadas, e consolida as entregas.
2. **Não delegue tarefas pequenas.** Leitura pontual, edição de poucas linhas ou um comando: o coordenador faz.
3. **Paralelismo só para subtarefas independentes**, sem arquivos em comum e sem dependência de resultado. Ordem natural com dependência: banco → tipos → frontend.
4. **Após alterações relevantes:**
   1. Executar os testes.
   2. Solicitar revisão independente (`code-reviewer`).
   3. Corrigir os problemas identificados (Crítico e Alto obrigatoriamente).
   4. Executar a validação final (testes de novo e, quando aplicável, `qa-engineer`).
   5. Apresentar o resumo do que foi implementado, com comandos e resultados reais.
5. **Não aceite aprovação sem evidência.** "Testes passaram" ou "aprovado" de um agente só vale com o comando executado e a saída real. Sem isso, a etapa conta como não verificada.

Skills: `/new-feature`, `/design-to-code`, `/debug-workflow`, `/release-check`.
