# Tripbook — CLAUDE.md

> **Status:** interface + autenticação (e-mail/senha) + viagens reais (listar, criar com capa, detalhes) integradas ao Supabase, com migrations e RLS testadas em PGlite. **Ainda não há projeto Supabase real**: sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app mostra "Backend ainda não configurado". Convites por link (uso único, 7 dias) e a aba Pessoas (papéis, remover, sair) existem. Módulos financeiro, roteiro, lugares e diário ainda não existem. Seções marcadas **(proposta)** ou **[A PREENCHER]** ainda não existem no código.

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
- **Duplicação ao criar:** a criação de viagem não é idempotente; um timeout seguido de reenvio pode duplicar. Uma solução é gerar o `id` no cliente, o que exige grant de insert em `id`.

### Proposta (ainda não implementado)

| Tabela           | Campos principais                                                                             | Observações                                                            |
| ---------------- | --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `expenses`       | `id`, `trip_id`, `paid_by`, `amount_cents`, `currency`, `category`, `description`, `spent_at` | `CHECK (amount_cents > 0)`                                             |
| `expense_splits` | `expense_id`, `user_id`, `amount_cents`                                                       | soma das partes = `expenses.amount_cents` (validada em função/trigger) |

Realtime previsto em `expenses` e `expense_splits`.

### Conectar a um projeto Supabase (passo do usuário)

1. Criar o projeto no painel do Supabase.
2. Copiar `.env.example` para `.env.local` e preencher a URL e a anon key. Nunca usar a `service_role`.
3. Aplicar as migrations, o que exige autorização explícita: `npx supabase link --project-ref <ref>` e depois `npx supabase db push`.
4. Em Auth → URL Configuration, incluir `<origem>/entrar` nos redirects permitidos.
5. Regenerar os tipos com `npm run db:types`, ou com `--project-id` no projeto remoto.

### Divisão por casal e saldos (requisito; modelagem em proposta)

Nem toda despesa é dividida por pessoa: às vezes a divisão é **por casal** (ou outro núcleo, como uma família). O módulo financeiro precisa mostrar **quanto cada um deve ou tem a receber**.

Tabelas e colunas a acrescentar ao modelo:

| Tabela / coluna             | Campos principais                                                        | Observações                                                                             |
| --------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `trip_households`           | `id`, `trip_id`, `name`, `kind` (`couple`/`family`/`individual`)         | núcleo de divisão dentro da viagem; um membro pertence a no máximo um núcleo por viagem |
| `trip_members.household_id` | FK para `trip_households` (nullable)                                     | membro sem núcleo é tratado como núcleo de uma pessoa                                   |
| `expenses.split_mode`       | `equal` / `by_amount` / `by_share`                                       | modo escolhido em cada despesa                                                          |
| `expense_splits`            | `expense_id`, `user_id`, `amount_cents`                                  | sempre por pessoa; a soma continua igual a `expenses.amount_cents`                      |
| `settlements`               | `id`, `trip_id`, `from_user_id`, `to_user_id`, `amount_cents`, `paid_at` | acertos já pagos; entram no cálculo do saldo                                            |

Regras de cálculo:

- **Saldo** = total pago − total devido + acertos recebidos − acertos pagos. Saldo positivo significa ter a receber; negativo, dever. A soma de todos os saldos da viagem é sempre zero (invariante, que deve ser testado).
- **Divisão por casal (decidido): o casal vale 2 cotas, 1 por pessoa.** Escolher um casal numa despesa é um atalho que inclui os dois membros como participantes. O cálculo continua por pessoa, então a despesa não precisa de um modo de divisão próprio para casal e o banco guarda só partes individuais. O núcleo serve para **agrupar**: o saldo do casal é a soma dos saldos dos membros, e o casal pode receber uma sugestão de acerto consolidada.
  - Exemplo: R$ 300,00 entre um casal (A, B) e uma pessoa (C) dá 3 cotas de R$ 100,00. A e B devem R$ 100,00 cada, e o casal deve R$ 200,00 no total.
- **Centavos:** tudo em inteiros. O resto da divisão (ex.: R$ 100,00 / 3) é distribuído 1 centavo por vez em ordem estável (por `id`), para que o resultado seja determinístico.
- **Sugestão de acertos:** calcular "quem paga quem" com o menor número de transferências, a partir dos saldos. É só exibição até alguém registrar um `settlement`.
- O cálculo é **lógica pura e isolada** (ex.: `src/features/finance/balances.ts`), com testes unitários obrigatórios antes de qualquer UI. O banco valida as somas; a UI nunca é a única barreira.

**Decisões em aberto (confirmar com o produto antes de implementar):**

1. ~~Quantas cotas vale o casal?~~ **Decidido: 2 cotas (1 por pessoa).**
2. O saldo exibido é **por pessoa, por casal ou ambos**?
3. Uma despesa pode ser paga "pelo casal", ou sempre por uma pessoa?
4. O núcleo é fixo na viagem, ou pode variar por despesa?

## Design system

- **Direção:** editorial, inspirada em diários de viagem. Papel off-white, verde profundo como cor principal, terrosos como secundárias, títulos serifados grandes, cards discretos, fotografias grandes. Evitar aparência de painel administrativo (grades de KPIs, tabelas, ícones em quadrados coloridos).
- **Tokens:** variáveis CSS em `src/index.css` (`:root`) expostas ao Tailwind v4 por `@theme inline`. Cores: `background` (papel), `foreground` (tinta), `card`, `primary` (verde floresta), `primary-soft`, `secondary` (areia), `terracotta`, `terracotta-soft`, `ochre`, `clay`, `muted`, `accent`, `border`, `input`, `ring`, `destructive`.
- **Contraste (calculado):**
  - `ochre` é só decorativo (3,68:1).
  - `text-terracotta` sobre `bg-terracotta-soft` só em texto ≥ 18px ou ícones (4,43:1).
  - As demais combinações de texto passam AA.
- **Tipografia:** `font-serif` (Fraunces) em h1–h3 e citações; `font-sans` (Inter) no texto; utilitário `.eyebrow` para rótulos editoriais.
- **Componentes base** (`src/components/ui`, padrão shadcn, um export por arquivo): `Button` (com `asChild` para links), `Card`, `Badge`, `Separator`, `Skeleton`, `Input`, `Label`, `NativeSelect`.
- **Componentes compostos:** `CoverImage` (foto ou placeholder ilustrado), `EmptyState` (aceita `h1` quando é o conteúdo da página), `ErrorState`, `SectionHeading`, `Brand`, `PageContainer`, `PageHeader`, `FormField` (rótulo, dica e erro ligados por `aria-describedby`), `FormAlert`.
- **Componentes de domínio:** `BackendNotConfigured` (`full`/`compact`), `NewTripLink`, `CoverPicker`, `TripCard`.
- **Hooks e utilitários compartilhados:** `useAsyncResource` (busca com descarte de respostas obsoletas), `useDocumentTitle`, `reportError` (console só em dev; nunca tokens nem dados pessoais), `getSafeRedirect`, `parseMoneyToCents`/`formatCents`/`currencyFractionDigits`.
- **Layout:** `AppShell` reúne sidebar (lg+), header e menu inferior (mobile). Os itens de navegação vêm de `nav-items.ts`, fonte única dos dois menus.
- **Regras:**
  - Use tokens; não use cores ou espaçamentos hardcoded.
  - Alvos de toque ≥ 44px (`min-h-11`).
  - Fonte da verdade visual: arquivo do Figma **[A PREENCHER: link]**. Os valores vêm do Figma via `figma-specialist`, nunca estimados.
  - Mobile-first; verificar em 375, 768 e 1280px; WCAG 2.1 AA.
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
