# Equipe de agentes de IA — Tripbook

Configuração do Claude Code como uma equipe de desenvolvimento especializada. As regras de delegação ficam no `CLAUDE.md` (seção **Como os agentes trabalham juntos**); este documento detalha os papéis, as ferramentas e os fluxos.

## Visão geral

```
                 Usuário
                    │
          Agente principal (coordenador)
   ┌────────┬───────┼─────────┬─────────┬──────────┐
frontend  backend  debugger  figma   code-reviewer  qa-engineer
```

O coordenador planeja, delega, integra e responde pelo resultado. Os especialistas trabalham em contexto próprio e devolvem um relatório.

## Agentes

| Agente               | Responsabilidade                                                                  | Quando chamar                                                         | Ferramentas                                                              | Modelo |
| -------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------ | ------ |
| `frontend-developer` | Páginas, componentes, formulários, acessibilidade, responsividade                 | UI nova ou alterada, refatoração de componentes                       | Read, Grep, Glob, Edit, Write, Bash                                      | sonnet |
| `backend-engineer`   | Schema, migrations, constraints, RLS, Auth, Storage, Realtime, segurança de dados | Qualquer mudança no banco ou em permissões; auditoria de segurança    | Read, Grep, Glob, Edit, Write, Bash                                      | opus   |
| `debugger`           | Causa raiz e correção mínima com evidência                                        | Erro, exceção, teste quebrado, build falhando, comportamento estranho | Read, Grep, Glob, Edit, Write, Bash                                      | opus   |
| `figma-specialist`   | Ler o Figma, extrair tokens, especificar, comparar fidelidade                     | Link do Figma, implementação a partir de design, checagem visual      | Todas herdadas (inclui MCP do Figma), **exceto** Edit/Write/NotebookEdit | sonnet |
| `code-reviewer`      | Revisão independente do diff por prioridade                                       | Após qualquer alteração relevante, antes de merge/release             | Read, Grep, Glob, Bash **restrito a git de leitura**                     | opus   |
| `qa-engineer`        | Planos de teste, execução, fluxos, permissões, regressões                         | Validar uma funcionalidade, antes de release, após correção de bug    | Read, Grep, Glob, Edit, Write, Bash                                      | sonnet |

`opus` fica com as funções em que um erro custa caro (segurança do banco, diagnóstico, revisão); `sonnet`, com implementação e testes de alto volume. Ajuste no campo `model:` de cada arquivo se a sua instalação oferecer outros modelos (`sonnet`, `opus`, `haiku` ou `inherit`).

## Como invocar

- **Automático:** o coordenador escolhe o agente pela `description` e pela tabela de delegação do `CLAUDE.md`.
- **Explícito, em linguagem natural:** "Use o backend-engineer para criar as políticas RLS de expenses".
- **Menção:** digite `@` e escolha o agente (ex.: `@code-reviewer revise o diff atual`).
- **Gerenciar:** `/agents` lista, cria e edita agentes. No app desktop, se o diálogo não abrir, veja os arquivos em `.claude/agents/` ou rode `claude agents` no terminal.

## Skills (fluxos de trabalho)

| Skill            | Uso                                                                                          | Invocação                                                         |
| ---------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `new-feature`    | Requisitos → arquitetura → plano → agentes → implementação → testes → revisão → documentação | `/new-feature <descrição>` ou automática                          |
| `design-to-code` | Figma → especificação → design system → componentes → validação visual                       | `/design-to-code <link do Figma>` ou automática                   |
| `debug-workflow` | Capturar → reproduzir → logs → causa raiz → corrigir → testar → prevenir                     | `/debug-workflow <erro>` ou automática                            |
| `release-check`  | Lint, testes, build, TypeScript, segurança, banco, checklist                                 | `/release-check` (**somente manual**: `disable-model-invocation`) |

## Fluxos típicos

- **Funcionalidade com banco e UI:** `/new-feature` → `backend-engineer` (migration + RLS) → tipos → `frontend-developer` → testes → `qa-engineer` → `code-reviewer` → correções → validação final.
- **Tela a partir do Figma:** `/design-to-code` → `figma-specialist` (especificação) → `frontend-developer` → `figma-specialist` (comparação) → `code-reviewer`.
- **Bug:** `/debug-workflow` → `debugger` → teste de regressão → `code-reviewer` se a correção tocar lógica sensível.
- **Antes de publicar:** `/release-check`.

Em paralelo, somente partes independentes (ex.: `figma-specialist` especificando a tela enquanto o `backend-engineer` cria a migration).

## Automações (hooks)

Configurados em `.claude/settings.json`; scripts em `.claude/hooks/` (Node, multiplataforma).

| Hook                | Evento                               | O que faz                                                                                                          | Salvaguardas                                                                                                                            |
| ------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `format-file.mjs`   | PostToolUse (Edit/Write/MultiEdit)   | Formata **só o arquivo editado** com o Prettier local                                                              | Só roda se existir o script `format` no `package.json` e o Prettier em `node_modules`; nunca bloqueia; não chama ferramentas (sem loop) |
| `quality-gate.mjs`  | Stop                                 | Roda `lint` e `typecheck` se existirem e se houve edição de código na sessão; em falha, devolve os erros ao Claude | `stop_hook_active` impede bloquear duas vezes seguidas (sem loop); testes não rodam aqui                                                |
| `readonly-bash.mjs` | PreToolUse (Bash) do `code-reviewer` | Permite só `git diff/log/show/status/blame/ls-files/rev-parse/merge-base`                                          | Bloqueia encadeamento, redirecionamento e `--output`                                                                                    |

Testes completos ficam nas skills e na regra "após alterações relevantes" do `CLAUDE.md`, porque podem ser lentos ou abrir em modo watch.

## Permissões e limitações

- **Leitura de segredos bloqueada:** `.env`, `.env.local`, `.env.production`, `supabase/.env`, `*.pem`, `*.key`.
- **Confirmação obrigatória:** `supabase db reset`, `db push`, `migration repair`, `link`, `psql`, `git push`.
- **Migrations nunca são aplicadas automaticamente.**
- **code-reviewer:** sem Edit/Write/NotebookEdit; Bash limitado por hook. Ele nunca corrige; quem corrige é o coordenador ou o agente responsável.
- **figma-specialist:** depende do Figma MCP estar conectado; se não estiver, ele avisa e não inventa valores. Não edita código.
- **Agentes não conversam entre si:** toda troca passa pelo coordenador, que repassa o contexto necessário.
- **Evidência obrigatória:** relatório sem comandos e saídas reais conta como não verificado.

## Manutenção

- Agentes: `.claude/agents/<nome>.md`; skills: `.claude/skills/<nome>/SKILL.md`.
- Confira se os nomes de scripts batem com a tabela de comandos do `CLAUDE.md` e com a tabela "Quem usa cada script" abaixo.
- Mantenha os prompts curtos: regras gerais vão no `CLAUDE.md`, regras de cada área em `docs/` ("Documentação por área"), e só o que é específico do papel vai no agente. Agentes e skills **apontam** para os arquivos de `docs/`, sem copiar o conteúdo.

## Quem usa cada script

| Script          | Usado por                                                |
| --------------- | -------------------------------------------------------- |
| `dev`           | desenvolvimento                                          |
| `build`         | release-check                                            |
| `typecheck`     | hook Stop, release-check                                 |
| `lint`          | hook Stop, release-check                                 |
| `format`        | habilita o hook de formatação                            |
| `format:check`  | release-check                                            |
| `preview`       | validação do build                                       |
| `test`          | skills, qa-engineer                                      |
| `test:watch`    | desenvolvimento                                          |
| `test:e2e`      | qa-engineer (exige Supabase local; sem ele, pula)        |
| `test:db-local` | backend-engineer, qa-engineer (exige Supabase local)     |
| `db:types`      | backend-engineer (exige o Supabase CLI e um banco local) |

Os hooks só executam scripts que existem; os marcados _(a criar)_ são ignorados até serem adicionados.
