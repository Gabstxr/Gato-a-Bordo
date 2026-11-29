# Gato a Bordo (antigo Tripbook) — CLAUDE.md

> **Status:** app web em uso com o Supabase real (15 migrations aplicadas, até `20261206000001` (a última aplicada pelo usuário com `supabase db push --remote` em 29/11/2026), e as Edge Functions `delete-account` e `delete-trip` publicadas; RLS e migrations testadas em PGlite). Publicado em https://gatoabordo.netlify.app (Netlify, `netlify.toml`). Prontos: autenticação por e-mail e senha (com esqueci e alterar senha), viagens (listar, criar com capa, detalhes), convites por link e Pessoas, Financeiro (com confirmação de pagamento e gráficos), Lugares, Roteiro, Diário e tempo real. Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY` o app mostra "Backend ainda não configurado".

## Objetivo

O **Gato a Bordo** (antes "Tripbook") é um app web para planejar e acompanhar viagens em grupo: criar viagens, convidar participantes, registrar despesas, dividir custos entre os membros, acompanhar o orçamento e manter todos sincronizados em tempo real.

**Nome:** o nome visível é "Gato a Bordo" (marca, títulos, `index.html`, textos). Por dentro continua `tripbook`: pasta e pacote, o tipo `TripbookClient`, as chaves do navegador (`tripbook-theme`, `tripbook:pending-invite`, `tripbook-roteiro-dias:*`; mudar apagaria preferências salvas), o `utm_source=tripbook` do Unsplash (precisa bater com o app registrado no Unsplash) e os nomes no banco (`tripbook.realtime_sent`, política "tripbook: …").

## Stack

- **Frontend:** React 19 + TypeScript 7 (`strict`, `noUncheckedIndexedAccess`) + Vite 8, alias `@/` → `src/`; React Router 8 (`createBrowserRouter`, de `react-router`).
- **UI:** Tailwind CSS v4 (sem `tailwind.config`; tokens em `src/index.css` via `@theme`) + componentes no padrão shadcn/ui (`components.json`), ícones lucide-react. Fontes DM Serif Display (títulos, só peso 400 normal e itálico), DM Sans (texto, variável) e DM Mono (dados e metadados; 400 e 500), self-hosted via `@fontsource`; uso em `docs/design-system.md`.
- **Formulários:** React Hook Form + Zod 4 (`@hookform/resolvers`).
- **Backend:** Supabase via `@supabase/supabase-js` (Auth com PKCE, PostgreSQL com RLS, Storage, Realtime por broadcast privado). Cliente em `src/lib/supabase.ts`, criado só quando as variáveis existem (`isSupabaseConfigured`).
- **Testes:** Vitest 5 + Testing Library (jsdom); PGlite (Postgres 18 em WASM) com stub de `auth`/`storage`/`realtime` em `supabase/tests`. E2E com Playwright em `e2e/`, contra o Supabase local (como rodar: `docs/PENDENCIAS.md`, item 1.4).
- **Qualidade:** oxlint (`.oxlintrc.json`) + Prettier com `prettier-plugin-tailwindcss`.

## Estrutura do projeto

```
src/
  app/               # router (exporta `routes`) e AppShell
  components/        # ui/ (shadcn), compostos, layout/ e illustrations/
  features/<área>/   # auth, trips (+ realtime/), home, finance, places, itinerary, journal, members, theme
  hooks/             # hooks compartilhados
  lib/               # supabase.ts, money.ts, dates.ts e utilitários
  pages/             # páginas/rotas
  test/              # setup do Vitest e fakes
  types/database.ts  # tipos do banco (gerados pelo `supabase gen types` + ajuste de `get_trip_invite`; ver docs/banco.md)
supabase/
  migrations/        # migrations SQL versionadas (todas aplicadas no projeto ligado)
  tests/             # harness PGlite + testes de RLS, Storage e Realtime
docs/                # documentação por área (ver abaixo); docs/arquivo/ guarda históricos
design/              # ilustrações originais e SVGs (fonte de src/components/illustrations)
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

## Comandos

| Script          | Comando                                                                                      |
| --------------- | -------------------------------------------------------------------------------------------- |
| `dev`           | `vite` (http://localhost:5173)                                                               |
| `build`         | `tsc -b && vite build`                                                                       |
| `typecheck`     | `tsc -b`                                                                                     |
| `lint`          | `oxlint`                                                                                     |
| `format`        | `prettier --write .`                                                                         |
| `format:check`  | `prettier --check .`                                                                         |
| `preview`       | `vite preview`                                                                               |
| `test`          | `vitest run` (frontend + banco em PGlite)                                                    |
| `test:watch`    | `vitest`                                                                                     |
| `test:e2e`      | `playwright test` (E2E; exige Supabase local, senão pula)                                    |
| `test:db-local` | `vitest run --config vitest.local-db.config.ts` (concorrência e Realtime no Supabase local)  |
| `db:types`      | `supabase gen types typescript --local > src/types/database.ts` (Supabase CLI + banco local) |

Quem usa cada script (hooks, skills, agentes): `docs/AI-TEAM.md`.

## Estratégia de testes

- **Unidade:** regras puras, principalmente divisão de despesas, arredondamento de centavos e orçamento. Cobertura obrigatória para lógica financeira.
- **Integração:** componentes com formulários e hooks de dados (Supabase mockado ou local).
- **RLS:** testes SQL ou de integração com dois ou mais usuários (membro, não membro, viewer).
- **E2E (`e2e/`):** cadastro/login, criar e editar viagem, convidar, registrar e dividir despesa.
- Nenhuma tarefa é declarada concluída sem os comandos executados e o resultado real.

## Regras de segurança

- **RLS habilitado em todas as tabelas**, com políticas na mesma migration da tabela. Nunca desabilitar RLS nem usar `USING (true)` para contornar erros.
- `service_role` e segredos **nunca** no frontend, no repositório, em logs ou em mensagens. O cliente usa só `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
- `.env*` fora do git (exceto `.env.example`, sem valores reais). O Claude é bloqueado de ler `.env` pelo `deny` do `.claude/settings.json` e pelo hook PreToolUse `.claude/hooks/block-env.mjs` (Read, Grep, Bash e PowerShell; libera `.env.example` e comandos que só olham nomes, como `git check-ignore`).
- Funções `SECURITY DEFINER` com `SET search_path = ''` e verificação de `auth.uid()`.
- Buckets de Storage privados por padrão, com políticas por viagem.
- Comandos destrutivos ou remotos no banco (`db reset`, `db push`, `migration repair`, `psql`, `DROP`/`TRUNCATE`) exigem autorização explícita do usuário. O settings força confirmação nos comandos do CLI.
- Migrations aplicadas não são editadas; corrija com uma nova migration. **Ordem de deploy:** a migration antes do frontend que depende dela.

## Documentação por área

**Pendências:** no início de cada tarefa nova, consulte [docs/PENDENCIAS.md](docs/PENDENCIAS.md) (o que falta, o que depende de decisão do produto, o que precisa de verificação). Ao concluir, decidir ou verificar um item, atualize-o lá.

Leia o arquivo da área **só quando a tarefa mexer nela**. Ao mudar comportamento, atualize o arquivo da área, não este; ao delegar, cite-o no pedido.

| Área          | Arquivo                                        | Quando ler                                                                                                      |
| ------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Banco         | [docs/banco.md](docs/banco.md)                 | tabelas, RLS, RPCs, limites e erros (viagens, convites, Pessoas, Lugares, Roteiro, Diário), conectar o Supabase |
| Financeiro    | [docs/financeiro.md](docs/financeiro.md)       | despesas, acertos e confirmação, motor de saldos, telas, gráficos, decisões de produto                          |
| Tempo real    | [docs/tempo-real.md](docs/tempo-real.md)       | canal `trip:<id>`, autorização, triggers, assinatura e reconexão no cliente                                     |
| Frontend      | [docs/frontend.md](docs/frontend.md)           | leitura sem corte (`assertComplete`), envio de imagens (`sanitizeImage`), erros traduzidos, sessão              |
| Design system | [docs/design-system.md](docs/design-system.md) | qualquer tela: tokens, contraste, tipografia, componentes, ilustrações, layout                                  |
| Agentes       | [docs/AI-TEAM.md](docs/AI-TEAM.md)             | papéis, fluxos, skills e hooks                                                                                  |

Lembretes que valem sempre: saldos vêm das partes **gravadas** e dos acertos **confirmados**; cores só por tokens (texto nunca em `primary`/`lagoon`/`terracotta-deco`, use os `*-ink`); alvos de toque ≥ 44px; um gato por tela, só em momentos de pausa.

## Como os agentes trabalham juntos

O **coordenador** (agente principal) planeja, delega, integra e responde pelo resultado. Especialistas em `.claude/agents/`, fluxos em `.claude/skills/`.

| Tipo de tarefa                      | Agente                      |
| ----------------------------------- | --------------------------- |
| Interface, componentes, React       | `frontend-developer`        |
| Banco de dados, SQL, RLS, Supabase  | `backend-engineer`          |
| Erros, exceções, falhas             | `debugger`                  |
| Referências visuais, arquivos Figma | `figma-specialist`          |
| Revisão independente                | `code-reviewer` (read-only) |
| Validação funcional                 | `qa-engineer`               |

1. **O coordenador integra.** Passa a cada agente objetivo, arquivos, critérios de aceite, decisões já tomadas e o arquivo de `docs/` da área, e consolida as entregas.
2. **Não delegue tarefas pequenas.** Leitura pontual, edição de poucas linhas ou um comando: o coordenador faz.
3. **Paralelismo só para subtarefas independentes**, sem arquivos em comum e sem dependência de resultado. Ordem natural: banco → tipos → frontend.
4. **Após alterações relevantes:** testes → revisão (`code-reviewer`) → corrigir (Crítico e Alto obrigatórios) → validar de novo (testes e, se couber, `qa-engineer`) → resumo com comandos e resultados reais.
5. **Não aceite aprovação sem evidência.** "Testes passaram" ou "aprovado" só vale com o comando executado e a saída real; sem isso, a etapa conta como não verificada.

Skills: `/new-feature`, `/design-to-code`, `/debug-workflow`, `/release-check`.
