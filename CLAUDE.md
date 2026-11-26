# Tripbook — CLAUDE.md

> **Status:** interface + autenticação (e-mail/senha) + viagens reais (listar, criar com capa, detalhes) integradas ao Supabase, com migrations e RLS testadas em PGlite. Projeto Supabase real ligado (8 migrations aplicadas, até `20261129000001`). Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app mostra "Backend ainda não configurado". Convites por link (uso único, 7 dias) e a aba Pessoas (papéis, remover, sair) existem. O módulo financeiro existe (banco, motor de cálculo e telas: despesas, saldos, acertos, núcleos e orçamento), ainda sem Realtime. A aba Lugares existe (banco, busca no Google e telas). O Roteiro existe (banco, reordenação por RPC, horário estilo agenda e telas). O Diário existe (banco, fotos no bucket `trip-journal` e telas). Seções marcadas **(proposta)** ou **[A PREENCHER]** ainda não existem no código.

## Objetivo

O Tripbook é um app web para planejar e acompanhar viagens em grupo: criar viagens, convidar participantes, registrar despesas, dividir custos entre os membros, acompanhar o orçamento e manter todos sincronizados em tempo real.

## Stack

- **Frontend:** React 19 + TypeScript 7 (`strict`, `noUncheckedIndexedAccess`) + Vite 8, alias `@/` → `src/`
- **Rotas:** React Router 8 (`createBrowserRouter`, importado de `react-router`)
- **UI:** Tailwind CSS v4 (sem `tailwind.config`; tokens em `src/index.css` via `@theme`) + componentes no padrão shadcn/ui (`components.json`), ícones lucide-react
- **Fontes:** Fraunces (títulos, serifada) e Inter (texto), self-hosted via `@fontsource-variable`
- **Formulários:** React Hook Form + Zod 4 (`@hookform/resolvers`)
- **Backend:** Supabase via `@supabase/supabase-js` (Auth com PKCE, PostgreSQL com RLS, Storage). Realtime ainda não usado. Cliente em `src/lib/supabase.ts`, criado só quando as variáveis existem (`isSupabaseConfigured`).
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
  features/home/     # painel (logado) e apresentação (deslogado) do Início
  hooks/             # hooks compartilhados
  lib/               # supabase.ts, money.ts, dates.ts, safe-redirect.ts
  pages/             # páginas/rotas
  test/              # setup do Vitest e fakes (fake-auth)
  types/database.ts  # tipos do banco (hoje escritos à mão; regenerar com `npm run db:types`)
supabase/
  migrations/        # migrations SQL versionadas (ainda não aplicadas em nenhum projeto)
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
- `.env*` fora do git (exceto `.env.example`, sem valores reais). O Claude é bloqueado de ler `.env` via `.claude/settings.json`.
- Funções `SECURITY DEFINER` com `SET search_path = ''` e verificação de `auth.uid()`.
- Buckets de Storage privados por padrão, com políticas por viagem.
- Comandos destrutivos ou remotos no banco (`db reset`, `db push`, `migration repair`, `psql`, `DROP`/`TRUNCATE`) exigem autorização explícita do usuário. O settings força confirmação nos comandos do CLI.
- Migrations aplicadas não são editadas; corrija com uma nova migration.

## Modelo de dados

### Implementado (`supabase/migrations/20261120000001…` e `…0002…`)

| Tabela / objeto      | Campos principais                                                                                                                        | Regras                                                                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `profiles`           | `id` (= `auth.users.id`), `display_name`, `avatar_url` (só `https://`)                                                                   | criado por trigger no cadastro; o usuário vê o próprio e o de quem divide viagem; atualiza só `display_name`/`avatar_url`                           |
| `trips`              | `id`, `title`, `destination`, `start_date`, `end_date`, `currency` (ISO, padrão BRL), `budget_cents`, `cover_path`, `created_by`         | membro lê; owner/editor atualizam; só owner apaga; `CHECK end_date >= start_date`; `cover_path` começa com `<id>/`; `created_by` imutável           |
| `trip_members`       | `trip_id`, `user_id`, `role` (`owner`/`editor`/`viewer`)                                                                                 | criador vira owner por trigger; **sem INSERT pela API** (só convite); um único owner; owner muda papel e remove os demais; editor/viewer podem sair |
| `trip_invites`       | `id`, `trip_id`, `role` (`editor`/`viewer`), `token_hash` (sha256), `created_by`, `expires_at` (+7 dias), `accepted_at/by`, `revoked_at` | só o owner lê e revoga; `token_hash` nunca legível pela API (grant por coluna); sem INSERT/DELETE direto; até 50 pendentes por viagem               |
| RPCs de convite      | `create_trip_invite(trip, role)`, `get_trip_invite(token)`, `accept_trip_invite(token)`                                                  | `SECURITY DEFINER`, só `authenticated`, sempre POST; erros estáveis em `message` (`invite_expired`, `invite_used`, `already_member`…)               |
| bucket `trip-covers` | caminho `<trip_id>/<arquivo>`                                                                                                            | privado, 5 MB, jpeg/png/webp; membro lê; owner/editor enviam                                                                                        |
| schema `private`     | `my_trip_ids()`, `my_trip_ids_with_role()`, `my_co_member_ids()`, `is_trip_member()`, `trip_role_of()`                                   | helpers `SECURITY DEFINER` fora da API; políticas usam `= any(array(select …))` para usar índice                                                    |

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
- Roteiro: ao criar ou mudar dia/horário, só o item salvo é encaixado na ordem cronológica (`planDayOrder`); "Ordenar por horário" ordena o dia inteiro.

### Conectar a um projeto Supabase (passo do usuário)

1. Criar o projeto no painel do Supabase.
2. Copiar `.env.example` para `.env.local` e preencher a URL e a anon key. Nunca usar a `service_role`.
3. Aplicar as migrations, o que exige autorização explícita: `npx supabase link --project-ref <ref>` e depois `npx supabase db push`.
4. Em Auth → URL Configuration, incluir `<origem>/entrar` nos redirects permitidos.
5. Regenerar os tipos com `npm run db:types`, ou com `--project-id` no projeto remoto.

### Módulo financeiro (banco, motor e telas implementados; Realtime ainda não)

Nem toda despesa é dividida por pessoa: às vezes a divisão é **por casal** (ou outro núcleo, como uma família). O módulo financeiro precisa mostrar **quanto cada um deve ou tem a receber**.

Banco (`supabase/migrations/20261125000001_finance.sql`):

| Tabela / coluna             | Campos principais                                                                                                    | Regras                                                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `trip_households`           | `id`, `trip_id`, `name`, `kind` (`couple`/`family`)                                                                  | owner/editor gerenciam; casal tem no máximo 2 membros; nome único por viagem                                                        |
| `trip_members.household_id` | FK composta para núcleo da mesma viagem (nullable)                                                                   | membro sem núcleo é núcleo de si mesmo; owner/editor alteram só essa coluna (trigger impede troca de `role` por esse caminho)       |
| `expenses`                  | `paid_by`, `amount_cents` (≤ 10^12), `description`, `category`, `spent_on`, `split_mode`, `created_by`, `updated_by` | escrita **só** pelas RPCs `create_expense`/`update_expense` (owner/editor); membros leem; owner/editor apagam                       |
| `expense_splits`            | `expense_id`, `trip_id`, `user_id`, `amount_cents` (≥ 0), `shares` (só em `by_share`, ≤ 1000)                        | sempre por pessoa; até 100 partes; soma = total garantida por constraint trigger deferred; `equal` com diferença ≤ 1 centavo        |
| `settlements`               | `from_user_id`, `to_user_id`, `amount_cents` (≤ 10^12), `paid_at`, `created_by`                                      | registram owner/editor ou o próprio `from_user_id`; apagam owner/editor, quem criou ou **quem recebe** (para contestar); sem UPDATE |

- Remover membro (ou ele sair) com despesas, partes ou acertos é bloqueado com `member_has_finance`.
- Realtime em `expenses` e `settlements`; `expense_splits` fica de fora (DELETE do Realtime não passa pela RLS). Toda mudança de partes atualiza `expenses.updated_at`.
- Capa do Unsplash (migration `20261126000001`): `trips.cover_url` (só `https://images.unsplash.com/`), `cover_credit_name`, `cover_credit_url` (só `https://unsplash.com/`); uma fonte de capa só (`cover_path` ou `cover_url`). Hotlink e crédito obrigatórios pelas diretrizes do Unsplash.
- **Risco aceito:** `VITE_UNSPLASH_ACCESS_KEY` e `VITE_GOOGLE_MAPS_API_KEY` vão no bundle. A do Google precisa de restrição por referrer e por API; a do Unsplash pode ter a cota esgotada por terceiros (evolução: proxy numa Edge Function).
- **Risco aceito, decisão de produto:** um leitor pode registrar "paguei X a Y". O recebedor pode apagar o acerto. Um fluxo de confirmação (`confirmed_at`) é a alternativa mais forte.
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
- Sem Realtime: a tela recarrega depois de cada escrita. Erros do banco são traduzidos em `finance-errors.ts`.

Regras de cálculo:

- **Saldo** = total pago − total devido + acertos pagos − acertos recebidos. Saldo positivo significa ter a receber; negativo, dever.
  - Exemplo: A deve R$ 50 e paga R$ 50 a B. O saldo de A vai de −5000 para 0 (soma o acerto pago), e o de B vai de +5000 para 0 (subtrai o acerto recebido).
  - A versão anterior deste documento tinha os sinais dos acertos invertidos; o motor implementa a fórmula correta e a testa. A soma de todos os saldos da viagem é sempre zero (invariante, que deve ser testado).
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
5. **Moeda:** uma moeda por viagem (`trips.currency`); sem conversão de câmbio.
6. **Quem calcula:** o cliente calcula as partes com o motor puro (`src/features/finance`). O servidor não recalcula, só valida: soma igual ao total, participantes membros, partes não negativas.

## Design system

- **Direção:** "álbum de recortes, com contenção". Papel kraft, fotos com moldura e fita, legendas curtas à mão, verde profundo como cor principal, terrosos como secundárias, títulos serifados grandes, cards discretos. Evitar aparência de painel administrativo (grades de KPIs, tabelas, ícones em quadrados coloridos). Referência visual aprovada: HTMLs de design (Diário, Roteiro, Visão geral, Paleta); os dados dessas telas eram exemplos, não copiar.
- **Tokens:** variáveis CSS em `src/index.css` (`:root` e `.dark`) expostas ao Tailwind v4 por `@theme inline`. Cores: `background` (papel), `foreground` (tinta), `card`, `primary` (verde floresta), `primary-soft`, `secondary` (areia), `terracotta`, `terracotta-soft`, `ochre`, `clay`, `plum`, `muted`, `accent`, `border`, `input`, `ring`, `destructive`. Do álbum: `frame` (moldura de foto), `tape` (fita, só enfeite), `nav` (fundo do menu e da sidebar), `scrim`/`scrim-foreground` (fundo escuro sobre fotos e atrás de diálogos, escuro nos dois modos; nunca use `foreground` como fundo de overlay, ele clareia no modo escuro). `ochre`, `clay`, `plum` e `tape` são decorativos. `.shadow-paper` é a sombra de recorte (no escuro, mais forte e sobre borda).
- **Modo escuro:** classe `.dark` no `<html>` (`@custom-variant dark`), com `color-scheme` coerente. Preferência `light` | `dark` | `system` (padrão) em `localStorage` (`tripbook-theme`, com try/catch). Sem flash: script inline em `index.html` (sem CSP no projeto; se um CSP for adicionado, o script precisa de hash ou nonce) mantém em sincronia a chave e as cores de `src/features/theme/theme.ts`. `ThemeProvider` (montado no `AppShell`), `useTheme` e `ThemeToggle` ficam em `src/features/theme`; o toggle está no `MobileHeader` e na `Sidebar` (todas as rotas passam pelo `AppShell`, inclusive o Início deslogado). O `aria-label` diz a ação ("Ativar modo escuro"/"Ativar modo claro"). O `<meta name="theme-color">` acompanha o tema.
- **Grão de papel:** `body::before` com ruído `feTurbulence` (data URI, sem imagem externa, estático), 5% no claro e 7% no escuro (`--paper-grain`); some com `prefers-reduced-transparency: reduce`.
- **Contraste (calculado, WCAG 2.1):** todo texto usado passa de 4,5:1 nos dois modos.
  - Claro: `foreground` 12,88:1 (papel) / 14,75:1 (card); `muted-foreground` 6,28 / 7,19; `primary` 6,50 / 7,44; `primary-foreground` sobre `primary` 7,44; `terracotta` 5,13 / 5,88 (4,55 sobre `terracotta-soft`, 4,53 sobre `secondary`); `destructive` 5,53 / 6,33; `destructive-foreground` sobre `destructive` 6,33.
  - Escuro: `foreground` 15,23:1 (papel) / 13,72:1 (card); `muted-foreground` 8,33 / 7,50; `primary` 9,08 / 8,18; `primary-foreground` sobre `primary` 8,19; `terracotta` 6,96 / 6,27 (5,21 sobre `terracotta-soft`); `destructive` 6,23 / 5,61; `destructive-foreground` sobre `destructive` 6,42.
  - `muted-foreground` passa em `muted`, `secondary` e `accent` (mín. 5,33 claro, 6,41 escuro). `ochre`, `clay`, `plum` e `tape` não são texto. Bordas e `input` são suaves por decisão de design (não atingem 3:1 de componente de interface); o rótulo e o foco visível carregam a identificação.
  - Recalcule ao mudar qualquer token (script de apoio: razão WCAG de cada par texto/fundo).
- **Tipografia:** `font-serif` (Fraunces) em h1–h3 e citações; `font-sans` (Inter) no texto; utilitário `.eyebrow` para rótulos editoriais; `font-hand` (Caveat) só para legendas curtas e decorativas.
- **Componentes base** (`src/components/ui`, padrão shadcn, um export por arquivo): `Button` (com `asChild` para links), `Card`, `Badge`, `Separator`, `Skeleton`, `Input`, `Label`, `NativeSelect`, `Textarea`.
- **Componentes compostos:** `CoverImage` (foto ou placeholder ilustrado), `PhotoFrame` (moldura de foto; `featured` gira ±1–2° e cola a fita), `EmptyState` (aceita `h1` quando é o conteúdo da página), `ErrorState`, `SectionHeading`, `Brand`, `PageContainer`, `PageHeader`, `FormField` (rótulo, dica e erro ligados por `aria-describedby`), `FormAlert`.
- **Componentes de domínio:** `BackendNotConfigured` (`full`/`compact`), `NewTripLink`, `CoverPicker`, `TripCard`, `ConfirmDialog`, `ThemeToggle`.
- **Hooks e utilitários compartilhados:** `useAsyncResource` (busca com descarte de respostas obsoletas), `useDocumentTitle`, `reportError` (console só em dev; nunca tokens nem dados pessoais), `getSafeRedirect`, `parseMoneyToCents`/`formatCents`/`currencyFractionDigits`/`centsToInput`, `tripDateWindow` (janela de ±1 ano das despesas e acertos), `useConfirmAction` (`src/hooks`, ação com diálogo de confirmação).
- **Layout:** `AppShell` reúne sidebar (lg+), header e menu inferior (mobile). Os itens de navegação vêm de `nav-items.ts`, fonte única dos dois menus.
- **Regras:**
  - Use tokens; não use cores ou espaçamentos hardcoded.
  - Alvos de toque ≥ 44px (`min-h-11`).
  - Fonte da verdade visual: arquivo do Figma **[A PREENCHER: link]**. Os valores vêm do Figma via `figma-specialist`, nunca estimados.
  - Mobile-first; verificar em 375, 768 e 1280px; WCAG 2.1 AA.
  - Enfeites do álbum: um por card (fita OU carimbo, nunca os dois); foto girada só no destaque (primeira entrada do dia, capa da viagem); texto à mão (`font-hand`) nunca carrega informação essencial e nunca vai em dados, botões ou rótulos; valores sempre com sinal e palavra, não só cor; grade de fotos do Diário: 1 (moldura), 2, 3 (1+2) ou mosaico de 4 com "+N".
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
