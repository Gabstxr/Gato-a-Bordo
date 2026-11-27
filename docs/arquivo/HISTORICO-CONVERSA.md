# Tripbook — histórico da conversa com o Claude (handoff)

> **Arquivado em 27/11/2026.** Passagem de bastão de 25/11/2026, mantida só como registro histórico. O estado atual do projeto está no `CLAUDE.md` e em `docs/` ("Documentação por área"); onde este texto divergir, valem eles.

> Documento para continuar o trabalho em outra conta/sessão do Claude Code.
> Gerado em 25/11/2026. Leia junto com `CLAUDE.md` (regras do projeto) e `docs/AI-TEAM.md` (equipe de agentes).

## Como usar este arquivo

1. Abra o Claude Code com a pasta `E:\Tripbook` como diretório de trabalho (assim `CLAUDE.md`, os agentes de `.claude/agents/` e as skills de `.claude/skills/` são carregados desde o início da sessão).
2. Cole o prompt da seção **"Prompt para retomar"** no fim deste arquivo.
3. O `CLAUDE.md` é a fonte da verdade sobre stack, modelo de dados, regras e decisões; este arquivo conta **como chegamos aqui** e **o que ficou pela metade**.

---

## 1. Linha do tempo

### Etapa 0 — Equipe de agentes (commit `7d906e0`)

- Pedido: configurar o Claude Code como uma equipe de desenvolvimento para o Tripbook, sem implementar o produto.
- Criados em `.claude/`:
  - **Agentes:** `frontend-developer`, `backend-engineer`, `debugger`, `figma-specialist`, `code-reviewer` (somente leitura) e `qa-engineer`.
  - **Skills:** `new-feature`, `design-to-code`, `debug-workflow` e `release-check`.
  - **Hooks** (Node, em `.claude/hooks/`):
    - `format-file.mjs` formata com Prettier após cada edição, se existir o script `format`.
    - `quality-gate.mjs` roda `lint` e `typecheck` no Stop, se houve edição; não entra em loop.
    - `readonly-bash.mjs` restringe o Bash do `code-reviewer` a git de leitura.
  - **`settings.json`:** nega leitura de `.env*`, `*.pem` e `*.key`, e pede confirmação para `supabase db reset/push`, `migration repair`, `link`, `psql` e `git push`.
- Criados também `CLAUDE.md` (com a seção DELEGAÇÃO DE TAREFAS) e `docs/AI-TEAM.md`.
- O projeto ainda não existia; a pasta `E:\Tripbook` foi escolhida depois.

### Etapa 1 — Fundação de interface (commit `7d906e0`)

- **Stack:** Vite 8, React 19, TypeScript 7 strict, Tailwind v4, padrão shadcn, React Router 8, Fraunces/Inter, lint com oxlint e Prettier.
- **Design system editorial:** papel off-white, verde floresta e terrosos. O contraste dos tokens foi calculado (ocre só decorativo; terracota sobre `terracotta-soft` só em texto grande).
- **Navegação:** sidebar no desktop e menu inferior no mobile.
- **Páginas:** Início, Viagens, Detalhes com abas (Visão geral, Financeiro, Roteiro, Lugares, Diário) e Conta.
- **Sem dados fictícios:** só `/viagens/exemplo`, sempre com o banner "Pré-visualização de layout".
- Revisão e QA corrigiram rolagem ao trocar de aba, foco/anúncio de página, datas impossíveis, landmarks e alvos de toque.
- Requisito do usuário registrado: **divisão de despesas por casal**, com "quanto cada um deve ou tem a receber". Decisão do usuário: **casal = 2 cotas (1 por pessoa)**.

### Etapa 2 — Auth, viagens reais e banco com RLS (commit `d78eebe`)

- **Ambiente:** a máquina não tem Supabase CLI nem Docker, e não há projeto Supabase. As migrations são testadas com **PGlite** (Postgres real em WASM) e um stub de `auth`/`storage` em `supabase/tests/harness.ts`.
- **Banco:**
  - Tabelas `profiles`, `trips` e `trip_members`, com RLS por comando.
  - Helpers `SECURITY DEFINER` no schema `private`; as políticas usam índice, e a listagem caiu de 95 ms para 1 ms em 6000 viagens.
  - Bucket privado `trip-covers`.
- **Frontend:**
  - Cliente Supabase opcional (PKCE). Sem as variáveis de ambiente, o app mostra "Backend ainda não configurado".
  - Login e cadastro por e-mail e senha; rotas protegidas com redirect interno seguro.
  - Criar viagem com capa, com limpeza do arquivo quando o envio falha no meio.
  - Dinheiro em centavos, sem float.
- **Testes:** Vitest + Testing Library, mais os testes de banco em PGlite.

### Etapa 3 — Convites e aba Pessoas (commit `7e83b96`)

- **Banco** (`supabase/migrations/20261124000001_trip_invites.sql`):
  - Tabela `trip_invites`: link de uso único, válido por 7 dias, papel editor ou viewer.
  - Só o hash sha256 do token é armazenado e nunca é legível pela API. Limite de 50 convites pendentes.
  - RPCs `create_trip_invite`, `get_trip_invite` (VOLATILE, só POST) e `accept_trip_invite`. O aceite é protegido contra corrida.
  - Inserção direta em `trip_members` foi **removida**: só se entra numa viagem por convite.
- **Frontend:**
  - Aba **Pessoas**: papéis, remover, sair, gerar, copiar e revogar links, com diálogo de confirmação acessível.
  - Página `/convite#<token>`: o token fica no fragmento e sai da barra de endereço ao carregar. Sem login, o convite fica guardado em `localStorage` por 1 hora (`tripbook:pending-invite`).
- **Revisão:** um problema **Alto** (token indo para `?para=` na URL) foi corrigido e confirmado no navegador.

### Etapa 4 — Módulo financeiro: banco + motor de cálculo (commit seguinte a `7e83b96`)

- **Decisões padrão adotadas pelo coordenador** (registradas no `CLAUDE.md`; o produto pode revisar):
  - saldo exibido por pessoa **e** por casal;
  - despesa sempre paga por **uma pessoa**;
  - núcleo **fixo na viagem**;
  - uma moeda por viagem;
  - o cliente calcula as partes e o servidor só valida.
- **Erro corrigido no `CLAUDE.md`:** a fórmula de saldo tinha os sinais dos acertos invertidos. O correto é **saldo = pago − devido + acertos pagos − acertos recebidos**.
- **Banco** (`supabase/migrations/20261125000001_finance.sql`):
  - Tabelas `trip_households`, `trip_members.household_id`, `expenses`, `expense_splits` e `settlements`.
  - RPCs `create_expense` e `update_expense`.
  - Constraint trigger deferred garantindo que a soma das partes é igual ao total.
  - `member_has_finance` bloqueia remover um membro com movimentação.
  - Realtime em `expenses` e `settlements`.
- **Motor puro** (`src/features/finance/`):
  - Divisão `equal`, `by_amount` e `by_share`, com o maior resto distribuído de forma determinística por id.
  - Saldos por pessoa e por núcleo.
  - Sugestões gulosas de "quem paga quem", com no máximo n−1 transferências.
  - 500 cenários aleatórios testando as invariantes.
- **Revisões e QA desta etapa:** nada Crítico. Dois apontamentos **Altos** no motor (A1 e A2) e vários Médios. Os agentes foram interrompidos por limite de uso, e as correções foram concluídas na sessão seguinte (seção 2).

---

## 2. Estado atual verificado (25/11/2026)

- **Commits:**
  - `7d906e0`: fundação + equipe.
  - `d78eebe`: auth + viagens + RLS.
  - `7e83b96`: convites e aba Pessoas (etapa 3). Validado sozinho num worktree: 26 arquivos e 422 testes passando, com typecheck, lint, format e build ok.
  - O commit seguinte traz o módulo financeiro (etapa 4): banco e motor.
- **Verificação final:** `npm test` passa com **32 arquivos e 582 testes**; `format:check`, `typecheck`, `lint` e `build` passam.
- **Revisão (`code-reviewer`):** nada Crítico nem Alto. Os apontamentos Médios e Baixos foram corrigidos.
- **QA (`qa-engineer`):** aprovado com ressalvas. Cada regra do `CLAUDE.md` tem um teste que a cobre. Não houve inspeção visual nem e2e.
- **Nada foi aplicado em nenhum banco real.** Não existe projeto Supabase.

### O que foi concluído na etapa 4

- **Banco:**
  - `updated_by` entrou nos tipos.
  - As funções de trigger, incluindo a trava de troca de papel, não podem ser executadas pela API, e há teste para isso.
  - Testes de núcleo e de limites (10^12, 100 partes, `shares` 1000/1001).
  - `update_expense` confere pertencimento e papel antes do `FOR UPDATE` e relê o papel com `FOR SHARE` depois da trava. `create_expense` lê o papel com `FOR SHARE`.
  - O teste de contrato `supabase/tests/finance-contract.test.ts` grava o payload do motor pelas RPCs reais e compara os saldos do motor com os do SQL.
- **Motor:**
  - A1: `by_amount` aceita parte 0.
  - A2: `computeBalancesFromStored` calcula a partir das partes gravadas. O `computeBalances` antigo, que redividia, saiu da API.
  - M1: `MAX_CENTS`, `MAX_SPLITS` e `MAX_SHARES`, com erros tipados.
  - M2: `buildExpenseSplitsPayload` é atribuível a `Json`.
  - M3: geradores de propriedade melhores e a propriedade de ida e volta.
  - Recusa de ids duplicados.
  - `chunkSettlementAmount` para acertos acima de 10^12.
  - Os ajustes menores da lista.
- **`tsconfig.db-tests.json`:** usa `moduleResolution: bundler` e o alias `@/`, para os testes de banco importarem o motor.

### Próximos passos sugeridos

1. Telas do financeiro: despesas, saldos e acertos, com leitura consistente (`expenses?select=*,expense_splits(*)`) e Realtime.
2. Teste com duas conexões, quando houver Supabase CLI, para as travas de `accept_trip_invite`, `create_expense` e `update_expense`.
3. As decisões de produto da seção 3.

---

## 3. Decisões e riscos em aberto (precisam do produto)

- **Excluir conta:** está bloqueado para quem criou viagens (`ON DELETE RESTRICT`) e para quem tem movimentação financeira (`member_has_finance`). Isso é um problema de LGPD. Opções: anonimizar o perfil, transferir a posse ou apagar.
- **Capas órfãs:** ao apagar uma viagem, a capa fica no Storage. A limpeza precisa de Edge Function ou job com `service_role`.
- **Acertos forjados:** um viewer pode registrar "paguei X a Y". Hoje o recebedor pode apagar o registro; a alternativa mais forte é um fluxo de confirmação (`confirmed_at`).
- **Duplicação ao criar viagem:** a criação não é idempotente; uma solução é gerar o id no cliente.
- **Convite pendente por navegador:** o convite guardado fica no navegador por 1 hora, não na conta. Outra pessoa no mesmo navegador o veria.
- **Concorrência real:** os testes com duas conexões (aceite de convite, edição de despesa) exigem o Postgres local do Supabase CLI.
- **Tipos escritos à mão:** `src/types/database.ts` foi escrito à mão. Depois de `npm run db:types`, reaplicar os ajustes de nulos de `get_trip_invite`.
- **Tamanho do bundle:** o JS principal passa de 500 kB; falta code-splitting.

---

## 4. Lições práticas desta conversa (evitam retrabalho)

- **Agentes só carregam no início da sessão.** Se `.claude/` for criado ou copiado no meio da sessão, os agentes do projeto não aparecem. Nesta conversa foi preciso usar `general-purpose` instruído a ler o arquivo do agente até a sessão ser reiniciada.
- **Setup de testes compartilhado:** `src/test/setup.ts` roda também nos testes de banco, que usam ambiente Node. Qualquer polyfill de DOM ali precisa de guarda (`typeof HTMLDialogElement !== 'undefined'`). Já aconteceu de todos os testes de banco quebrarem por isso.
- **Não aceitar "passou" sem rodar.** Um agente relatou testes de banco passando, mas eles estavam quebrados por uma mudança paralela no setup. O coordenador deve sempre rodar `npm test` depois de juntar o trabalho dos agentes.
- **Servidores Vite antigos** podem continuar escutando nas portas 5173 e 5174 e servir um grafo de módulos velho (tela em branco, erros de import). Confira com `netstat -ano | grep -E ":517[34]"` e encerre só os processos `vite`.
- **Testar formulários sem backend:** suba uma instância apontando para um endereço local inexistente, sem criar `.env`:
  ```bash
  VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_ANON_KEY=chave-de-teste-local npx vite --port 5174 --strictPort
  ```
- **Migrations já commitadas, mas nunca aplicadas:** a regra do projeto é não editar migrations aplicadas. Como nenhuma foi aplicada em banco real, as correções desta conversa editaram as migrations novas diretamente. A partir do primeiro `db push`, toda correção deve virar uma migration nova.
- **Windows:** o shell é Git Bash e PowerShell. Os hooks são em Node para funcionar nos dois.

---

## 5. Comandos úteis

```bash
npm run dev            # http://localhost:5173
npm test               # frontend + banco (PGlite)
npx vitest run supabase   # só banco
npx vitest run src        # só frontend
npm run typecheck && npm run lint && npm run format:check && npm run build
```

Para conectar um Supabase real, veja "Conectar a um projeto Supabase" no `CLAUDE.md`. `db push` exige autorização explícita.

---

## 6. Prompt para retomar

Cole na nova sessão (aberta em `E:\Tripbook`):

```
Leia CLAUDE.md, docs/AI-TEAM.md e docs/HISTORICO-CONVERSA.md.
As etapas 0 a 4 estão commitadas (banco e motor financeiros; telas do financeiro ainda não existem).
1. Rode npm test, typecheck, lint e format:check e confirme o estado descrito na seção 2 do histórico.
2. Proponha o plano das telas do financeiro (seção 2, "Próximos passos") e espere minha aprovação antes de implementar.
3. Siga o fluxo do CLAUDE.md: testes → code-reviewer → corrigir → qa-engineer → resumo com evidências.
4. Pergunte antes de commitar.
Responda em português.
```
