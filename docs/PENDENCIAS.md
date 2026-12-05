# Pendências do desenvolvimento

> Documento central de acompanhamento do Gato a Bordo (antigo Tripbook). **Consulte no início de cada tarefa nova.** Ao concluir, decidir ou verificar um item, mova-o de seção, registre a data e a evidência (comando e saída real). O detalhe técnico continua no arquivo de origem de cada área; este documento só consolida.

**Última conferência:** 28/11/2026. Fontes: `CLAUDE.md`, `docs/banco.md`, `docs/financeiro.md`, `docs/tempo-real.md`, `docs/frontend.md`, `docs/AI-TEAM.md`, `docs/arquivo/HISTORICO-CONVERSA.md` e a auditoria desta data.

**Estado em 27/11/2026, depois dos commits `209fec1` (documentação) e `6a75040` (despesa idempotente) em `master`, sem push:**

- **Lote "Financeiro e integridade" (1.1, 2.2, 2.4, 2.5 e 3.6): concluído em 27/11/2026.**
  - 1.1 implementado e validado no banco real (itens 3.9 e 4.8).
  - 2.2, 2.4 e 2.5 decididos (item 4.5).
  - 3.6 validado no app (item 4.7).
- **Abertos:**
  - Pendências confirmadas: 1.6 (falta publicar a função), 1.8, 1.9, 1.10 (excluir conta: implementado em 28/11/2026, falta o usuário aplicar; item 4.15). Fechados em 28/11/2026: 1.2 (item 4.10), 1.3 (29/11/2026), 1.5 (item 4.9), 1.4 (validado; ver o item), 1.7 (item 4.11) e 1.11 (item 4.14).
  - Decisões do produto: nenhuma aberta. 2.1, 2.3 e 2.6 a 2.10 decididas em 28/11/2026 (item 4.12); 2.9 e 2.10 (senha) implementadas (item 4.13).
  - Verificações: 3.2 (3.1, 3.4 e 3.5 concluídos em 28/11/2026; 3.3 e 3.8 em 29/11/2026, no Supabase local).
- **Fechados nesta data:**
  - 1.1, implementado e validado.
  - 2.2, 2.4 e 2.5, decididos.
  - 3.6, 3.7 e 3.9, verificados.
- **Próximo passo do usuário:** publicar o frontend do commit `6a75040`. A migration já está no banco, e a validação foi feita com o app rodando localmente (`npm run dev`) contra o banco real.

**Atualização de 28/11/2026 (lote de interface, commitado em `master`, sem push):** submenu de viagens na barra lateral, rolagem para o topo ao trocar de rota, casais e famílias movidos para Pessoas (lista única com modal, nome opcional), layout mais largo, capa só na Visão geral com gato pequeno nas outras abas e revisão de linguagem simples em todo o site (guia em `docs/design-system.md`, seção "Voz e linguagem"). Evidência: `npm test` com 1751 testes passando (106 arquivos); `typecheck`, `lint` e `format:check` sem erros. Não conferido no navegador. Abertos novos: 1.8 e 1.9.

**Evidência da conferência (27/11/2026, na máquina local):**

- `npm test`: 1699 testes passaram (1699), em 100 arquivos.
- `npm run typecheck`, `npm run lint` e `npm run format:check`: sem erros.
- `npm run build`: concluído, com o aviso "Some chunks are larger than 500 kB" (`index-*.js` com 1.180,15 kB, 349,39 kB gzip).
- Ambiente: o Supabase CLI responde (`npx supabase --version` = 3.4.0), mas o Docker não está instalado (`docker: command not found`). Sem Docker não há Postgres local do Supabase.

**Legenda:**

- **Implementado:** o código existe.
- **Validado:** há evidência registrada de execução (teste automatizado, conferência no navegador ou no banco real), com data.
- Prioridade: crítica, alta, média ou baixa. A prioridade é a proposta desta consolidação; o produto pode revisar.
- Itens do histórico antigo só entram como pendentes depois de conferidos no código atual.

---

## 1. Pendências confirmadas

Itens conferidos no código ou na documentação atual em 27/11/2026.

### 1.1 Criação de despesa não é idempotente

Concluído em 27/11/2026 (commit `6a75040`; migration `20261203000001` aplicada). Validado no banco real: ver o item 4.8. Falta só publicar o frontend.

### 1.2 Criação de viagem não é idempotente

Concluído em 28/11/2026: migration `20261205000001` aplicada no projeto ligado e frontend publicado em `https://gatoabordo.netlify.app`. Ver o item 4.10.

### 1.3 Testes de concorrência com duas conexões

**Concluído em 29/11/2026.** `supabase/local-tests/concurrency.test.ts` roda no Postgres do Supabase local com duas conexões reais (pacote `postgres`). Cada cenário segura uma transação aberta, confirma pelo `pg_stat_activity` que a outra conexão ficou esperando a trava e só então faz o commit:

- aceite duplo do mesmo convite por duas pessoas: só o primeiro vale, o segundo recebe `invite_used`;
- editor rebaixado a viewer enquanto cria ou edita a despesa: a escrita espera e é recusada (`not_trip_editor`), nada é gravado;
- despesa sendo criada enquanto o owner rebaixa o editor: o rebaixamento espera e a despesa fica gravada;
- duas chamadas de `create_expense` com o mesmo `p_expense_id`: uma despesa só e o mesmo id nas duas; com dados diferentes, a segunda recebe `expense_already_saved`.

Comando: `npm run test:db-local` (Docker Desktop aberto e `npx supabase start`; config em `vitest.local-db.config.ts`, fora do `npm test`). Os 6 cenários passaram em todas as 6 execuções feitas.

### 1.4 Testes E2E (Playwright)

- **Situação (28/11/2026):** validado. Com Docker Desktop 29.9.3 e Supabase CLI 3.4.0 (`npx supabase start`, migrations aplicadas no banco local), `npm run test:e2e` passou: 7 de 7 (cerca de 40 s). Sem Supabase local, os testes pulam com o motivo.
- **Observado:** em algumas execuções o vite registra `trips:list` ou `trips:my-role` "Falha ao buscar…" sem o teste falhar. Aparece no fim de um teste, quando o Playwright fecha a página com uma busca em andamento; não se repetiu em três execuções seguidas e não afeta o usuário.
- **Módulo:** Qualidade (todos os fluxos).
- **Prioridade:** alta. A estratégia de testes do `CLAUDE.md` exige E2E.
- **O que cobre:**
  - `e2e/auth.spec.ts`: cadastro, login, senha errada e rota protegida sem sessão.
  - `e2e/trips.spec.ts`: criar viagem e editar viagem (`/viagens/:id/editar`: título e orçamento).
  - `e2e/invite-expense.spec.ts`: Ana gera o convite em Pessoas, Bruno entra pelo link em outra sessão do navegador, e Ana registra R$ 100,00 dividido igualmente (R$ 50,00 para cada um).
- **Como funciona:**
  - Backend: só o Supabase local. O padrão é `http://127.0.0.1:54321`, com a anon key de demonstração do CLI. `E2E_SUPABASE_URL` e `E2E_SUPABASE_ANON_KEY` trocam esses valores. Uma URL fora de localhost interrompe a execução (`e2e/support/local-supabase.ts`).
  - App: o Playwright sobe o `vite` na porta 5174 (`--strictPort`, sem reaproveitar servidor). As variáveis do processo vencem o `.env.local`, então o app nunca aponta para o banco real. Google Maps e Unsplash ficam desligados.
  - Usuários de teste: `e2e/fixtures/users.ts` (Ana e Bruno, e-mails `@e2e.tripbook.test`, senha só de teste). O global setup (`e2e/global-setup.ts`) cria as contas pelo cadastro comum do Auth local, sem `service_role`. O cadastro usa um e-mail novo a cada execução, e as viagens têm título único. Por isso dá para rodar de novo sem limpar o banco.
  - Sem Supabase local: o global setup não recebe resposta de `/auth/v1/health`, avisa no terminal, e cada teste pula com a mensagem "Supabase local fora do ar…".
  - Os testes ficam fora do `npm test`, porque o `include` do Vitest só pega `src/` e `supabase/tests/`.
- **Como rodar (exige Docker):**
  1. O `supabase/config.jsonc` (gerado por `npx supabase init`, com `enable_confirmations: false`) já está no repositório.
  2. Docker Desktop aberto e `npx supabase start`. Ele aplica as migrations de `supabase/migrations` no banco local. A anon key local é lida sozinha de `npx supabase status -o json` (o CLI 3.x gera uma por instalação); `E2E_SUPABASE_ANON_KEY` ainda vence, se definida.
  3. Só na primeira vez: `npx playwright install chromium`.
  4. `npm run test:e2e`.
- **Concluído quando:** o `npm run test:e2e` passar contra o Supabase local, com a saída registrada aqui. Os seletores seguem os textos e rótulos atuais e não foram conferidos em execução real. Se algum falhar na primeira rodada, ajuste o spec.

### 1.5 Tipos do banco escritos à mão

Concluído em 28/11/2026. Ver o item 4.9.

### 1.6 Arquivos órfãos no Storage

- **Estado (29/11/2026):** publicado. O usuário fez o deploy da função `delete-trip` e o frontend foi publicado (informado no chat em 29/11/2026). Conferido de fora: a função responde 204 ao preflight e `UNAUTHORIZED_NO_AUTH_HEADER` a um POST sem login (Verify JWT ligado); o site serve o bundle novo. **Falta** excluir uma viagem de teste no app real e conferir que a capa some do Storage.
- **O que mudou:** a tela "Editar viagem" ganhou "Excluir viagem" (só o dono, confirmando com o nome da viagem). O app chama a Edge Function `supabase/functions/delete-trip`, que apaga a viagem **com o token do usuário** (a RLS `trips_delete_owner` exige owner; senão, 404) e depois apaga as pastas `<trip_id>/` de `trip-covers` e `trip-journal` com `service_role`, no servidor. A limpeza fica em `supabase/functions/_shared/trip-files.ts`, a mesma do `delete-account`.
- **Ordem:** a função responde assim que a viagem some e apaga os arquivos depois da resposta (`EdgeRuntime.waitUntil`), para a tela não esperar o Storage. 404 só vira "já não existe ou só o dono pode excluí-la" quando o corpo é `trip_not_found`; outro 404 (função não publicada) é erro genérico.
- **Revisão (code-reviewer, 29/11/2026):** nada Crítico nem Alto. Corrigidos os Médios (404 do gateway confundido com "não é dono", espera pela limpeza do Storage antes de responder, falta de teste de `deleteTrip`) e os Baixos de foco, Unicode na confirmação, saída sem JSON do `supabase status` e detecção da função servida. Ficaram: código repetido entre as duas funções e entre as telas de exclusão, e CORS `*` (auth por Bearer).
- **Risco aceito:** a política de DELETE direto em `trips` continua (os testes de cascade a usam). Um owner que apague a viagem pela API, sem o app, deixa os arquivos; ninguém os lê, porque as políticas do Storage exigem ser membro.
- **Testes:** `supabase/tests/delete-trip-function.test.ts` (regras do handler), `src/pages/trip-edit-page.test.tsx` (dono, editor, confirmação, 404) e `supabase/local-tests/delete-trip-function.test.ts` (função servida no Supabase local: o editor recebe 404; a dona apaga a viagem e a capa some do Storage).
- **Passo do usuário (feito em 29/11/2026):** `npx supabase functions deploy delete-trip`; no painel (Edge Functions › delete-trip), "Verify JWT" ligado. Depois, publicar o frontend.
- **Concluído quando:** a exclusão de uma viagem de teste com capa, no app real, apagar a viagem e a pasta dela em `trip-covers`.

### 1.7 Bundle principal acima de 500 kB

Concluído em 28/11/2026. Ver o item 4.11.

### 1.8 Nome opcional do casal/família: migration aplicada, falta validar no app real

- **Descrição:** `supabase/migrations/20261204000001_optional_household_name.sql` deixa `trip_households.name` opcional. O frontend novo (casais e famílias em Pessoas) grava `name = NULL` quando o campo fica vazio.
  - Com o banco antigo, isso falha com 23502; a tela mostra "Dê um nome ao casal/família para salvar." (`household_name_required`).
  - Depois que existir grupo sem nome, **não volte o frontend** para uma versão anterior: a antiga faz `name.trim()` e quebra o Financeiro.
- **Módulo:** Banco + Financeiro/Pessoas.
- **Prioridade:** alta (ordem de deploy).
- **Dependências:** nenhuma (migration aplicada no projeto ligado em 27/11/2026, com autorização do usuário; `migration list --remote` mostra local = remoto até `20261204000001`).
- **Origem:** pedido do produto em 27/11/2026; revisão de código do mesmo dia.
- **Concluído quando:**
  - `npx supabase migration list --remote` mostra `20261204000001` aplicada.
  - Só então o frontend é publicado.
  - No projeto real, criar um casal/família sem nome mostra os nomes das pessoas.

### 1.9 Revisão de linguagem: conferir no app

- **Descrição:** os textos do site foram reescritos em linguagem simples (frases curtas, ordem direta, "Você recebe R$ 50 de Ana" no lugar de "Ana paga a Você"). Os testes cobrem os textos, mas ninguém olhou as telas depois da troca.
- **Módulo:** todas as telas.
- **Prioridade:** média.
- **Concluído quando:** o produto percorre Financeiro, Roteiro, Lugares, Diário, Pessoas, convite e login e aprova os textos (ou pede ajustes).

### 1.10 Excluir conta (decisão 2.1)

- **Estado (29/11/2026):** publicado. O usuário aplicou a migration `20261206000001` (`db push --remote`), fez o deploy da função `delete-account` e publicou o frontend (informado no chat em 29/11/2026; a saída dos comandos não foi registrada). Conferido de fora: a função responde 204 ao preflight e `UNAUTHORIZED_NO_AUTH_HEADER` sem login (Verify JWT ligado). **Falta** só a conferência no app (passo 5).
- **Descrição:** "Excluir minha conta" na Conta, com confirmação pela senha atual (conferida no servidor).
  - Viagens que a pessoa criou passam para o membro mais antigo (editor antes de viewer). Viagem sem mais ninguém é apagada com tudo dela (despesas, lugares, roteiro, diário, capa e fotos).
  - Histórico financeiro fica: o perfil é anonimizado ("Conta excluída"), e despesas, partes e acertos continuam apontando para o mesmo id, para os saldos dos outros não mudarem.
  - O login é apagado por uma Edge Function com `service_role` (nunca no frontend); o trigger em `auth.users` faz a transferência e a anonimização na mesma transação.
- **Módulo:** Auth, Viagens, Financeiro (banco, Edge Function e frontend).
- **Prioridade:** alta (LGPD).
- **Passos do usuário (nesta ordem; a migration antes do frontend; 1, 2 e 4 feitos em 29/11/2026):**
  1. Aplicar a migration `20261206000001_delete_account.sql`: `npx supabase db push --remote --dry-run` para conferir e depois `npx supabase db push --remote`.
  2. Publicar a função: `npx supabase functions deploy delete-account`. Não precisa criar segredo: `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` o Supabase já define nas Edge Functions. No painel (Edge Functions → delete-account), confira que "Verify JWT" está ligado (é o padrão).
  3. Regenerar os tipos (opcional; `profiles.deleted_at` já foi adicionado à mão): `npx supabase gen types --lang typescript --remote --schema public > src/types/database.ts` e reaplicar o ajuste de `get_trip_invite` (ver `docs/banco.md`).
  4. Publicar o frontend (Netlify).
  5. Conferir no app com contas de teste: (a) dona de viagem com outro membro, (b) viagem só dela com capa, (c) com despesa e acerto; depois, olhar os saldos dos outros e o Storage.
- **Concluído quando:** os passos acima forem feitos e a conferência (5) passar.

### 1.12 Pessoas fora do app: falta conferir no app

- **Estado (04/12/2026):** migration `20261209000001` aplicada e frontend publicado (commit `117aaa5`), com autorização da usuária. As 3 viagens e a despesa que existiam ficaram iguais. Falta só o passo 3.
- **Descrição:** a migration `20261209000001_expense_outside_people.sql` (item 4.25) foi aplicada em 04/12/2026. O frontend novo sempre envia `p_extra_people` e lê `expenses.extra_people`. Se for publicado antes da migration, o Financeiro quebra: o SELECT pede uma coluna que não existe, e as RPCs não têm o parâmetro.
- **Módulo:** Banco + Financeiro.
- **Prioridade:** alta (ordem de deploy).
- **Passos do usuário (nesta ordem; comandos remotos só com autorização):**
  1. `npx supabase db push --remote --dry-run` deve mostrar só `20261209000001` e `20261210000001` (item 1.14, nasce desligada) pendentes. Depois, `npx supabase db push --remote`.
  2. Publicar o frontend.
  3. Conferir no app: criar uma despesa igual com "Pessoas fora do app" = 1, ver o resumo, a linha "+1 fora do app" e os saldos (a parte de fora fica com quem pagou); editar e voltar para 0.
- **Rollback:** só enquanto todas as despesas tiverem `extra_people = 0`, porque o frontend antigo recusa partes que somam menos que o total.
- **Concluído quando:** `npx supabase migration list --remote` mostra `20261209000001`, o frontend está publicado e a conferência (3) passou.

### 1.13 Entrar com o Google: configuração que só o usuário faz

- **Descrição:** o botão "Entrar com o Google" (em Entrar) e "Continuar com o Google" (em Criar conta) está pronto no código (01/12/2026; ver `docs/frontend.md`, seção "Entrar com o Google"). Sem a configuração abaixo, o clique leva a uma página de erro do Supabase ("provider is not enabled"). Nenhuma migration: o trigger `handle_new_user` já usa o `full_name`/`name` que o Google manda.
- **Módulo:** Auth.
- **Estado (04/12/2026):** ligado. A usuária fez os passos 1 a 4 e informou no chat que a entrada pelo Google funcionou. Conferido de fora: `/auth/v1/authorize?provider=google` leva à tela de login do Google sem erro, e o site publicado tem o botão. **Falta** conferir (b) cancelar e (c) entrar por um link de convite, do passo 5; (a) e (d) não foram informados um a um.
- **Prioridade:** baixa (só conferência). Para esconder o botão: tirar `VITE_GOOGLE_SIGN_IN` do Netlify e publicar de novo.
- **Passos do usuário (nesta ordem):**
  1. **Google Cloud Console** (console.cloud.google.com, projeto do app):
     1. Google Auth Platform (antiga "Tela de consentimento OAuth"): público **Externo**; nome "Gato a Bordo", e-mail de suporte, domínios autorizados `supabase.co` e `gatoabordo.netlify.app`, política de privacidade `https://gatoabordo.netlify.app/privacidade`. Escopos: só `openid`, `email` e `profile` (o padrão, sem verificação do Google). Publique o app: no modo "Teste", só os usuários de teste conseguem entrar.
     2. Clientes (ou Credenciais) → Criar cliente → **ID do cliente OAuth** → tipo **Aplicativo da Web**.
     3. Origens JavaScript autorizadas: `https://gatoabordo.netlify.app` e `http://localhost:5173`.
     4. URIs de redirecionamento autorizados: `https://<projeto>.supabase.co/auth/v1/callback` (o `<projeto>` é o ID do projeto, o mesmo de `VITE_SUPABASE_URL`; o Supabase mostra essa URL pronta na tela do provedor Google).
     5. Copie o **Client ID** e o **Client Secret**.
  2. **Supabase** (painel do projeto) → Authentication → Sign In / Providers → **Google**: ative, cole o Client ID e o Client Secret e salve. O Client Secret fica **só** no painel do Supabase: nunca no repositório, nos arquivos de ambiente, no Netlify ou em mensagens.
  3. **Supabase** → Authentication → **URL Configuration**:
     - Site URL: `https://gatoabordo.netlify.app`.
     - Redirect URLs: `https://gatoabordo.netlify.app/**` e `http://localhost:5173/**`. O `/**` é preciso porque a volta é `/entrar?para=…` (a confirmação de e-mail também volta a `/entrar`, e o link de senha a `/redefinir-senha`).
  4. Definir `VITE_GOOGLE_SIGN_IN=true` no Netlify e publicar o frontend.
  5. Conferir no app: (a) conta nova pelo Google cai logada, com o nome do Google em Conta; (b) cancelar na tela do Google volta a Entrar com "Você cancelou a entrada com o Google."; (c) abrir um link de convite deslogado, entrar pelo Google e cair no convite; (d) quem já tem conta de e-mail e senha e entra pelo Google com o mesmo e-mail cai na mesma conta (o Supabase liga as duas pelo e-mail verificado).
- **Limite conhecido:** quem entra só pelo Google não tem senha, e "Alterar senha" e "Excluir conta" (Conta) pedem a senha atual. Hoje essa pessoa precisa antes usar "Esqueci a senha" para criar uma. A Conta avisa e leva até lá (item 2.11).
- **Concluído quando:** os passos 1 a 4 estiverem feitos e a conferência (5) passar.

---

### 1.14 Plano anual (Central de cobrança, Asaas)

- **Decidido em 03/12/2026:** só plano anual, R$ 99 (pode mudar até o lançamento); grátis até 6 pessoas por viagem; qualquer membro pagante libera até 30; vencer não tira ninguém; viagens que já existem ficam isentas.
- **Pronto neste app, desligado:** limite no banco, recebimento dos avisos, `/planos` escondida e cancelamento ao excluir a conta (`docs/banco.md`, "Plano anual"). Em 04/12/2026 a migration foi aplicada (`enforced_since` nulo) e o frontend publicado sem `VITE_BILLING_URL`. As funções `billing-notice` e `delete-account` (versão nova) não foram publicadas.
- **Central:** em `E:\central-cobranca`, publicada em 04/12/2026 no projeto Supabase `central-cobranca`, só Sandbox e com um app inventado. Plano anual no cartão passou com webhook real (pagar, cancelar, estornar). Falta o Pix anual, a renovação e a recusa no cartão (`docs/sandbox.md` de lá).
- **Testar no Sandbox:** só no computador (as duas stacks locais) ou num projeto Supabase separado, **nunca no projeto real do Gato a Bordo**. Acesso ganho no Sandbox valeria de graça no lançamento, e a `version` guardada poderia fazer o app ignorar avisos verdadeiros.
- **Ordem do lançamento (a ordem importa):**
  1. Aplicar `20261210000001` (feito em 04/12/2026).
  2. Conferir se os logins usam chave assimétrica: `/auth/v1/.well-known/jwks.json` não pode vir com `keys` vazio. Se precisar trocar a chave, testar `delete-account` e `delete-trip` depois da troca.
  3. Criar o segredo `BILLING_APP_SECRET` (igual ao `APP_SECRET_GATO_A_BORDO` da Central) e publicar `billing-notice` e `delete-account`. **Ainda não criar `BILLING_URL`.**
  4. Na Central de produção, cadastrar o app com `supabase/snippets/novo-app.sql`: `return_url` = `https://SITE/planos`; `notify_url` = `https://PROJETO.supabase.co/functions/v1/billing-notice`; `allowed_origins` com o endereço do site; plano `anual`, só preço `YEARLY`.
  5. Com um login real, confirmar que `POST /cancel` na Central responde 200.
  6. Só então criar o segredo `BILLING_URL`. Antes disso, a Central recusaria o cancelamento e **ninguém conseguiria excluir a conta**.
  7. Definir `VITE_BILLING_URL` no Netlify, publicar o site e ligar o limite: `update private.billing_settings set enforced_since = now();`.
- **Se o projeto real já recebeu avisos do Sandbox:** antes de ligar, desligar a Central do Sandbox, trocar o `BILLING_APP_SECRET` e esvaziar `private.billing_access`.
- **Desligar tudo:** `update private.billing_settings set enforced_since = null;`, remover o segredo `BILLING_URL` e esvaziar `VITE_BILLING_URL`. Quem já assina continua sendo cobrado pela Central: cancelar por lá.
- **Limites conhecidos:**
  - Quem já paga não pode ser convidado para uma viagem grátis que já tem 6 pessoas: o convite é barrado antes de saber quem vai entrar. Saída: alguém que já está na viagem assina.
  - Se a exclusão da conta falhar depois do cancelamento, a assinatura fica cancelada e a pessoa vê só o erro genérico. Tentar de novo funciona.
- **Antes de cobrar de verdade:** contador (CNPJ, nota) e advogado; termos de uso; `privacy-page.tsx` com Asaas e dados de pagamento; desistência em 7 dias pela própria tela; aviso 30 dias antes da renovação; teto de fotos por viagem; conversa com organizadores reais. A cobrança real exige autorização expressa da dona do produto.

## 2. Precisa de decisão do produto

### 2.1 Excluir conta (LGPD)

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Implementado em 28/11/2026 (item 4.15) e publicado em 29/11/2026; falta conferir no app (item 1.10). Ajuste na implementação: a confirmação é a senha atual (conferida na Edge Function), não o e-mail, pelo mesmo motivo da 2.10; o nome anonimizado é "Conta excluída" ("Pessoa que saiu" confundia com sair da viagem).

### 2.2 Saída de membro com histórico financeiro

Decidido em 27/11/2026: a saída continua bloqueada. Ver o item 4.5.

### 2.3 Convite pendente guardado no navegador

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Risco aceito, registrado em `docs/frontend.md`, "Sessão e convites".

### 2.4 Despesa paga por viewer

Decidido em 27/11/2026: continua permitida. Ver o item 4.5.

### 2.5 Padrões do Financeiro adotados pelo coordenador

Decidido em 27/11/2026: os dois padrões foram confirmados. Ver o item 4.5.

### 2.6 Chave do Unsplash exposta no bundle

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Risco aceito por enquanto; o proxy em Edge Function entra se a cota do Unsplash for esgotada.

### 2.7 Tela de editar viagem

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Implementada em 28/11/2026: item 4.14.

### 2.8 Escrita do avatar

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Não haverá avatar por enquanto; o UPDATE de `avatar_url` continua revogado.

### 2.9 Esqueci a senha

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Implementado em 28/11/2026: item 4.13.

### 2.10 Alterar senha

Decidido em 28/11/2026 pelo coordenador, com delegação do usuário (item 4.12). Implementado em 28/11/2026: item 4.13.

### 2.11 Excluir conta e alterar senha para quem entra só pelo Google

Decidido em 04/12/2026 pela usuária: continua pedindo a senha, e a Conta avisa quem entra só pelo Google (em Senha e em Excluir conta), com link para `/esqueci-senha`. O Supabase não diz se essa pessoa já criou a senha (`app_metadata.providers` segue só com `google`), então o aviso é uma pergunta e continua aparecendo depois. Testes em `src/pages/account-page.test.tsx`. **Falta** conferir no app real, com uma conta só do Google: criar a senha pelo link do e-mail e depois trocá-la na Conta.

---

## 3. Precisa de verificação

### 3.1 Acesso público do Realtime desligado no painel

Concluído em 28/11/2026: o usuário mostrou Realtime → Settings com "Allow public access to channels" desligado. Registrado em `docs/tempo-real.md`.

### 3.2 Políticas e publicação do Realtime no projeto ligado

**Concluído em 29/11/2026.** As duas consultas de `docs/tempo-real.md` rodaram no projeto ligado, com autorização do usuário, via `npx supabase db query --remote --read-only` (transação só de leitura).

- **`pg_policies` de `realtime.messages`:** uma única política, `tripbook: trip members receive trip broadcasts` (PERMISSIVE, SELECT, `{authenticated}`, só `extension = 'broadcast'` em tópico `trip:<id>` de `private.my_trip_ids()`). Não há outra política permissiva.
- **`pg_publication_tables` de `supabase_realtime`:** nenhuma tabela. Não há `expenses` nem `settlements`; o app usa só broadcast por trigger.

### 3.3 Autorização do servidor Realtime real

**Concluído em 29/11/2026, no Supabase local.** `supabase/local-tests/realtime-auth.test.ts` usa o `supabase-js` de verdade, com login pelo Auth local e o broadcast disparado pelo trigger, no canal privado `trip:<id>`:

- a dona e um membro entram (`SUBSCRIBED`) e recebem o aviso de `trips`;
- um não membro e um anon não entram e não recebem nada;
- o membro removido, ainda conectado, recebe o aviso (sem dados) da própria remoção, que faz o app recarregar e sair do canal (3.4); ao entrar de novo, é recusado e não recebe mais nada.

Comando: `npm run test:db-local`. O projeto ligado não foi testado assim; ele usa a mesma migration e o mesmo servidor Realtime.

### 3.4 Membro removido sai do canal

**Concluído em 28/11/2026.** `src/pages/trip-layout-realtime.test.tsx` monta o `TripLayout` com o Realtime falso: o broadcast de `trip_members` recarrega a viagem, ela volta vazia (RLS), a tela sai da viagem, o canal é removido e renovar o token não reabre. Mutação conferida: passando o id da rota direto a `useTripRealtime`, o teste falha. O servidor real continua no item 3.3.

### 3.5 Restrição da chave do Google Maps

Concluído em 28/11/2026: o usuário mostrou o Google Cloud (projeto tripbook, Credenciais) com as duas chaves restritas por referenciadores HTTP e a 2 APIs. O app usa a Maps JavaScript API e a Places API (biblioteca `places` em `src/lib/google-places.ts`). Resta ao usuário conferir que os referenciadores são só `http://localhost:5173/*` e o domínio do site, e apagar a chave que o app não usa.

### 3.6 Confirmação de pagamento no ambiente real

Concluído em 27/11/2026. Ver o item 4.7.

### 3.7 Migrations aplicadas no projeto ligado

Concluído em 27/11/2026. Ver o item 4.6.

### 3.8 Mensagem de `too_many_cover_uploads` vinda do Storage

**Concluído em 29/11/2026.** No Supabase local (`supabase/local-tests/storage-limits.test.ts`), a 21ª capa é recusada e o Storage devolve só `database error, code: P0001`, sem o texto da exceção. Na política do `trip-covers`, P0001 só sai desse limite (as outras recusas são de RLS), então `uploadCover` passou a reconhecer esse formato e mostra "Capas demais enviadas…" (teste em `trips-api.test.ts` com os dois formatos).

### 3.9 Despesa idempotente: validar no projeto real

Concluído em 27/11/2026. Ver o item 4.8.

---

## 4. Concluído e validado

Itens com evidência registrada. A coluna "Validação" diz o que foi verificado e o que não foi.

### 4.1 Confirmação de pagamento (antigo "acertos forjados")

- **Descrição:** um leitor podia registrar "paguei X a Y" e mudar o saldo sozinho.
  - Agora o acerto nasce pendente quando não é o recebedor quem registra.
  - Ele só entra no saldo depois de `confirm_settlement`.
- **Módulo:** Financeiro.
- **Implementação:**
  - `supabase/migrations/20261202000001_settlement_confirmation.sql`, registrada como aplicada.
  - Frontend em `src/features/finance`.
- **Origem:** `docs/arquivo/HISTORICO-CONVERSA.md`, seção 3 ("Acertos forjados"), e `docs/financeiro.md`.
- **Validação:** testes automatizados passando em 27/11/2026 (`supabase/tests/settlement-confirmation.test.ts` e os testes de frontend, dentro de `npm test`). Validação manual no ambiente real em 27/11/2026: item 4.7.

### 4.2 Telas do Financeiro

- **Descrição:** é o "próximo passo 1" do histórico: despesas, saldos e acertos com leitura consistente (embed `expenses?select=*,expense_splits(*)`) e tempo real. Hoje também têm gráficos.
- **Módulo:** Financeiro.
- **Origem:** `docs/arquivo/HISTORICO-CONVERSA.md`, "Próximos passos sugeridos", e `docs/financeiro.md`.
- **Validação:** testes automatizados passando em 27/11/2026 (`npm test`). Não há registro de validação manual completa no navegador. O E2E está pendente (item 1.4).

### 4.3 Tempo real por broadcast privado

- **Descrição:** canal `trip:<id>`, triggers, autorização por política, recarga silenciosa e reconexão.
- **Módulo:** Tempo real.
- **Origem:** `docs/tempo-real.md`.
- **Validação:**
  - Testes automatizados passando em 27/11/2026 (`supabase/tests/realtime.test.ts` e `realtime-refresh.test.tsx`).
  - Teste no navegador contra o Realtime real em 26/11/2026: duas abas no Roteiro, mudança em cerca de 1,5 s.
  - Os casos negativos e a configuração do painel seguem pendentes (itens 3.1 a 3.4).

### 4.4 Portões de qualidade locais

- **Descrição:** testes, tipos, lint, formatação e build.
- **Módulo:** Qualidade.
- **Origem:** `CLAUDE.md`, "Comandos".
- **Validação:** em 27/11/2026, no código dos commits `209fec1` e `6a75040`:
  - `npm test`: 1699 testes passaram, em 100 arquivos;
  - `typecheck`, `lint` e `format:check` sem erros;
  - `build` concluído, com o aviso do item 1.7.

### 4.5 Decisões do Financeiro (27/11/2026)

- **Descrição:** o produto decidiu manter o comportamento atual nos itens 2.2, 2.4 e 2.5.
  - **2.2:** a saída ou remoção de quem tem despesas, partes ou acertos continua bloqueada (`member_has_finance`). O caso `settlement_not_member` fica inalcançável de propósito. Se a saída for liberada um dia, o motor precisa ser ajustado junto.
  - **2.4:** a despesa paga por viewer continua permitida. Quem registra continua sendo owner/editor.
  - **2.5:** saldo exibido por pessoa **e** por núcleo, e núcleo fixo na viagem.
- **Módulo:** Financeiro e Pessoas.
- **Origem:** `docs/financeiro.md`, "Saída de membro com histórico financeiro", "Despesa paga por viewer" e "Decisões do módulo financeiro" 2 e 4.
- **Validação:**
  - Decisões registradas em `docs/financeiro.md`, sem mudança de código.
  - O bloqueio e a mensagem da aba Pessoas já têm teste: `src/features/members/trip-people.test.tsx`, `members-api.test.ts` e os testes de banco de `member_has_finance`.
  - Todos passaram no `npm test` de 27/11/2026.

### 4.6 Migrations aplicadas no projeto ligado (antigo 3.7)

- **Descrição:** as migrations do remoto batem com as locais.
- **Módulo:** Banco.
- **Origem:** `CLAUDE.md`, "Status".
- **Validação (27/11/2026):**
  - `npx supabase db push --remote --dry-run` mostrou que só faltava a `20261203000001`.
  - Depois do push, o mesmo comando respondeu "Remote database is up to date".
  - O `npx supabase migration list --remote` lista as 12 migrations, de `20261120000001` até `20261203000001`, com local igual ao remoto.

### 4.7 Confirmação de pagamento no ambiente real (antigo 3.6)

- **Descrição:** validação manual, no banco real, do fluxo de confirmação de pagamento (migration `20261202000001`):
  - registrar o pagamento;
  - ver o pendente chegar em tempo real;
  - confirmar o recebimento;
  - "Não recebi";
  - permissão de apagar um acerto confirmado.
- **Módulo:** Financeiro.
- **Origem:** `docs/financeiro.md`, "Confirmação de acerto" e "Confirmação de pagamento".
- **Roteiro usado:**
  - Duas sessões: A (owner) numa janela normal e B (viewer) numa janela anônima.
  - O app rodou localmente (`npm run dev`), ligado ao Supabase real.
  - A viagem de teste tinha uma despesa de A dividida com B. Os passos:
  1. B registra o pagamento em "Quem deve para quem". Esperado: aviso "Fica pendente até A confirmar", item em "Aguardando confirmação", saldo sem mudança e a sugestão marcada "aguardando confirmação de A".
  2. A vê o pendente chegar sem recarregar, com "Confirmar recebimento" e "Não recebi".
  3. A confirma. Esperado nas duas janelas: o acerto em "Pagamentos registrados", os saldos zerados e a sugestão sumindo.
  4. B registra outro pagamento, e A clica em "Não recebi". Esperado: o registro some e o saldo não muda.
  5. B (viewer) não tem a opção de apagar o acerto confirmado.
- **Validação (27/11/2026):** o usuário executou o roteiro e relatou que "deu certo", sem divergências. O resultado não foi registrado passo a passo.

### 4.8 Despesa idempotente no projeto real (antigo 3.9 e 1.1)

- **Descrição:** `create_expense` aceita `p_expense_id`, e o formulário gera o id uma vez e o reenvia em toda tentativa.
  - Reenvio com os mesmos dados: o banco devolve a despesa já gravada.
  - Reenvio com dados diferentes: `expense_already_saved`.
  - Id de outra viagem ou de outro autor: `expense_id_conflict`.
  - Detalhes em `docs/financeiro.md`, "Criação idempotente".
- **Módulo:** Financeiro (banco e frontend).
- **Implementação:**
  - Commit `6a75040`, em `master`, sem push.
  - A migration `20261203000001_idempotent_create_expense.sql` foi aplicada em 27/11/2026, com autorização do usuário: `npx supabase db push --remote --yes`, depois de um `--dry-run`.
  - O frontend ainda não foi publicado. O frontend antigo continua funcionando com o banco novo, porque o parâmetro é opcional.
- **Origem:**
  - Item 1.1.
  - `docs/banco.md`, "Criação de viagem idempotente" (antes "Duplicação ao criar viagem").
  - `docs/financeiro.md`, "Criação idempotente".
- **Validação local (27/11/2026):**
  - `supabase/tests/idempotent-expense.test.ts`: 12 testes passaram. Cobrem reenvio igual, reenvio diferente (inclusive modo, cotas, conta conjunta e parte repetida), conflito, viewer e não membro, chamada antiga, privilégios e a fonte do caminho de corrida.
  - Testes de frontend: o mesmo `p_expense_id` no reenvio após falha de rede, e a mensagem de `expense_already_saved`.
  - `npm test`: 1699 testes passaram; `typecheck`, `lint`, `format:check` e `build` sem erros.
  - Revisão independente (`code-reviewer`): nada Crítico nem Alto. Os dois Médios (lacunas de teste) e dois Baixos (mensagem e contagem de partes) foram corrigidos. Os outros três Baixos foram registrados como riscos aceitos em `docs/financeiro.md`.
- **Validação no banco real (27/11/2026):**
  - Com o app local ligado ao Supabase real, foi registrada a despesa "Trihappy" (R$ 40,00, dividida igualmente entre 2 pessoas).
  - O pedido `create_expense` foi reenviado pelas DevTools: Network, depois "Copy as fetch", depois o Console. O pedido levava o mesmo corpo e o mesmo `p_expense_id`.
  - A resposta trouxe o mesmo id (`b54847fd-5d2c-4de3-9769-11c647f913a1`). Depois de recarregar o Financeiro, a despesa aparece uma vez só.
  - Observação: o "Copy as fetch" do Chrome gera `credentials: "include"`, que o CORS do Supabase recusa ("Failed to fetch"). Para reenviar, troque por `"omit"`. O "Replay XHR" não existe para chamadas `fetch`.
- **Não verificado:** a corrida entre duas chamadas simultâneas com o mesmo id, que passa pelo `unique_violation` de `expenses_pkey`. Ver o item 1.3.

### 4.9 Tipos do banco gerados pelo CLI (antigo 1.5)

- **Descrição:** `src/types/database.ts` agora vem do `supabase gen types`, com um único ajuste manual documentado no próprio arquivo: em `get_trip_invite`, os campos da viagem são `string | null` (vêm nulos para convite inválido de não membro).
- **Módulo:** Banco e frontend (tipos).
- **Como foi gerado (28/11/2026):**
  - Sem Docker, o `npm run db:types` (`--local`) não roda. Com autorização do usuário, os tipos foram gerados do projeto ligado: `npx supabase gen types --lang typescript --remote=<ref> --schema public` (só leitura do schema), depois `npx prettier --write`.
  - O resultado bate com o arquivo escrito à mão: o tipo só muda no `get_trip_invite`, onde o ajuste foi reaplicado. As outras diferenças são de formatação ou de ordem dos campos.
- **Validação (28/11/2026):** `npm run typecheck` sem erros; `npm test` com 1754 testes passando (1754).
- **Ao regenerar:** reaplicar o ajuste e os comentários do topo do arquivo (ver `docs/banco.md`, "Tipos gerados").

### 4.10 Viagem idempotente (antigo 1.2)

- **Descrição:** a tela Nova viagem gera o `id` da viagem uma vez (`crypto.randomUUID()`) e o reenvia em toda tentativa. O reenvio dá `23505 trips_pkey`, que o cliente trata como "já criada": regrava os campos com os valores atuais e segue para a capa. Detalhes em `docs/banco.md`, "Criação de viagem idempotente".
- **Módulo:** Viagens (banco e frontend).
- **Implementação (28/11/2026):**
  - O grant de INSERT em `trips` não aceitava `id` (`20261120000001`, linha 316). A migration nova `20261205000001_idempotent_create_trip.sql` concede `insert (id)` e faz `trips_enforce_creator_limit` deixar id já existente para a pkey (sem isso, quem estava em 200 viagens recebia `too_many_trips` no reenvio).
  - Frontend: `createTrip(client, tripId, values, cover)` em `src/features/trips/trips-api.ts`; id guardado em `src/pages/new-trip-page.tsx`.
  - Commit no branch `claude/trip-idempotente-bb9900`, sem push.
- **Validação local (28/11/2026):**
  - `supabase/tests/idempotent-trip.test.ts` (PGlite): 7 testes passaram. Cobrem id do cliente, reenvio (23505 sem segunda viagem), id de viagem alheia, reenvio no limite de 200, RLS de `created_by`, anon e `id` sem UPDATE.
  - `src/features/trips/trips-api.test.ts`: reenvio depois de falha de rede com o mesmo id, regravação dos campos, capa no reenvio, linha invisível e 23505 em outra constraint.
  - `src/pages/new-trip-page.test.tsx`: dois envios na mesma tela mandam o mesmo id.
  - `npm test`: 1766 testes passaram, em 108 arquivos. `npm run typecheck`, `npm run lint` e `npm run format:check`: sem erros.
- **Não verificado:**
  - ~~Migration não aplicada~~: o usuário aplicou com `npx supabase db push --remote` em 28/11/2026 (informado no chat; a saída do comando não foi registrada).
  - Corrida real entre dois envios simultâneos do mesmo id (o PGlite tem uma conexão só). Ver o item 1.3.
  - Não conferido no navegador.

### 4.11 Code-splitting por rota (antigo 1.7)

- **Descrição:** o JS principal passou de 1.182,28 kB (348,78 kB gzip) para 294,96 kB (91,90 kB gzip), e o `build` não avisa mais de chunk acima de 500 kB. O limite do aviso não foi alterado.
  - As páginas usam `lazy` no router (`src/app/router.tsx`) e viram chunks próprios. Ficam no JS principal só o Início, o 404, a página de erro, as guardas e o layout da viagem.
  - Primeira carga direto numa rota lazy: esqueleto `PageLoading` (`HydrateFallback` da raiz). Na troca de página, a anterior fica na tela com `aria-busy` no `<main>` até o chunk chegar. Falha ao baixar o chunk cai no `errorElement` da raiz (`RouteErrorPage`, com "Tentar de novo" que recarrega).
  - O zod saiu do caminho inicial: as regras do arquivo de capa foram para `src/features/trips/cover-file.ts` e os links de atribuição do Unsplash para `src/lib/unsplash-attribution.ts`.
  - O Supabase ficou num chunk próprio (`supabase-*.js`, 217,55 kB, 56,25 kB gzip), via `codeSplitting.groups` em `vite.config.ts`. Ele é usado já na primeira tela e muda pouco entre deploys, então fica em cache.
  - Primeira carga hoje: principal, `supabase`, `lib`, `dist` e `use-auth`, somando cerca de 658 kB (197 kB gzip), contra 1.182 kB (349 kB gzip) antes.
- **Módulo:** Frontend (build).
- **Cuidado:** use a forma função (`lazy: async () => ({ Component })`). A forma objeto (`lazy: { Component }`) faz o React Router apagar a função no objeto compartilhado de `routes`, e um segundo router (os testes) fica sem a página.
- **Validação (28/11/2026):**
  - `npm run build`: concluído sem o aviso de 500 kB. Maiores chunks: `index` 294,96 kB, `supabase` 217,55 kB, `new-trip-page` 170,23 kB, `schemas` (zod) 133,12 kB.
  - `npm test`: 1755 testes passaram, em 106 arquivos. Os testes do router e da barra de cadernos esperam o carregamento das rotas (`src/test/render-route.tsx`), e um teste novo cobre o esqueleto da primeira carga.
  - `npm run typecheck`, `npm run lint` e `npm run format:check`: sem erros.
- **Revisão e ajustes (28/11/2026):**
  - `code-reviewer`: nada Crítico nem Alto. Corrigidos os dois Médios e um Baixo: falha de chunk agora recarrega uma vez sozinha e, se repetir, mostra "O app foi atualizado. Recarregue para continuar." e registra com `reportError`; testes novos para chunk com erro e `aria-busy` (`src/app/route-loading.test.tsx`); esqueleto com aviso em `role="status"`. Ficaram como Baixo aceito: `waitForRouter` sem limite de tempo próprio e a repetição dos blocos `lazy` no router.
  - Depois do merge no `master`: `npm test` com 1772 testes (109 arquivos), `typecheck`, `lint`, `format:check` e `build` (principal 295,97 kB, sem o aviso) sem erros.
  - Conferido no navegador com o build de produção (`vite preview`): troca de página baixa o chunk sob demanda; carga direta em rota lazy funciona; `/viagens` sem sessão vai para `/entrar?para=%2Fviagens`; com o chunk de `/criar-conta` apagado do `dist`, a primeira falha recarrega a página e a segunda mostra a tela de erro com o aviso de app atualizado; "Tentar de novo" recupera depois que o arquivo volta. Não testado com leitor de tela nem com rede lenta.

### 4.12 Decisões de produto (28/11/2026)

O usuário delegou as decisões ao coordenador ("você faz a parte do código e decisões"). Revise e diga se alguma deve mudar.

- **2.1 Excluir conta:** excluir de verdade o login e anonimizar o que outros usam. Viagens passam para o membro mais antigo; viagem só da pessoa é apagada; o histórico financeiro fica com o perfil anonimizado. Motivo: a LGPD pede a exclusão, e apagar despesas mudaria os saldos dos outros. Implementação: item 1.10.
- **2.3 Convite no navegador:** risco aceito. O token fica só 1 hora, sai no logout e no `SIGNED_OUT`, e é preciso estar no mesmo navegador. Trocar por `sessionStorage` quebraria a volta pela confirmação de e-mail, que abre outra aba.
- **2.6 Chave do Unsplash:** risco aceito por enquanto. A chave de acesso do Unsplash é pública por natureza (só lê fotos) e o pior caso é esgotar a cota; o proxy entra se isso acontecer.
- **2.7 Editar viagem:** fazer a tela (feita: item 4.14).
- **2.8 Avatar:** sem avatar por enquanto; o app usa nomes e iniciais, e os gatos são a identidade visual.
- **2.9 Esqueci a senha:** link por e-mail do Supabase Auth (PKCE), aberto no mesmo navegador do pedido; a resposta nunca diz se o e-mail tem conta; a página do link só libera o formulário com o evento `PASSWORD_RECOVERY`.
- **2.10 Alterar senha:** na Conta, pedindo a senha atual antes de trocar, para quem pega o aparelho com a sessão aberta não conseguir.

### 4.13 Esqueci a senha e alterar senha (antigos 2.9 e 2.10)

- **Telas:** `/esqueci-senha` (link "Esqueci a senha" em Entrar), `/redefinir-senha` (destino do e-mail, fora do `RequireAuth`) e a seção "Senha" na Conta. Ações no `AuthProvider`: `requestPasswordReset`, `changePassword` e `setNewPassword`, com `recovering` no contexto.
- **Validação local (28/11/2026):** `src/features/auth/password-flows.test.tsx` cobre pedido do link com `redirectTo`, senha atual errada, "mesma senha", recusa sem `PASSWORD_RECOVERY`, liberação e fechamento da recuperação, formulário e as duas páginas.
- **Depende do usuário no painel do Supabase:** `/redefinir-senha` (local e produção) nas Redirect URLs, Site URL, modelo de e-mail "Reset Password" em português e SMTP próprio. Sem isso, o e-mail não sai ou o link volta para a Site URL.
- **Não verificado:** envio real do e-mail e o link no projeto ligado.

### 4.14 Editar viagem (antigo 1.11)

- **Tela:** `/viagens/:id/editar` (`src/pages/trip-edit-page.tsx`), com link "Editar viagem" em "Sobre a viagem" na visão geral só para owner e editor (`useMyTripRole`, `canEditTrip`). Reusa o formulário de criação (`TripForm`, antes `NewTripForm`) com valores iniciais, a capa atual e "Remover capa".
- **Estados:** viagem de exemplo (não edita), carregando o papel, erro com "Tentar de novo", viewer (explica que não pode), formulário; erros de rede, servidor, `currency_locked` e `not_editor` (o update voltou sem linha: perdeu o papel) aparecem no formulário.
- **Capa:** `updateTrip` em `trips-api.ts`. Arquivo novo: sanitizado antes de salvar (recusado = nada muda, mensagem via `coverRejectedMessage`), enviado como `<id>/cover-<timestamp>.<ext>`, ligado e só então o antigo é apagado. Unsplash ou remover: grava junto dos campos e apaga o arquivo antigo. Falha no envio: os campos ficam salvos, a capa anterior continua e a tela fica na edição com o aviso no campo da capa (salvar de novo tenta a capa outra vez). A capa atual do Unsplash aparece com o crédito.
- **Revisão (code-reviewer, 28/11/2026):** corrigidos o aviso de falha da capa que se perdia ao voltar ao layout, as mensagens "A viagem não foi criada." na edição, o crédito do Unsplash na capa atual e o erro sem saída quando o papel foi perdido. Riscos aceitos: moeda fora da lista vira BRL no formulário (só dado legado); se a URL assinada falha, a edição não vê a capa do Storage (trocar deixa o objeto antigo órfão); o caminho antigo vem do snapshot da viagem (edição simultânea pode deixar órfão); o papel não recarrega em tempo real (o banco confere ao salvar).
- **Validação local (28/11/2026):** `tsc -b`, `oxlint`, `prettier --check .`, `vitest run` e `npm run build` passaram (112 arquivos, 1808 testes). Testes em `trips-api.test.ts` (`updateTrip`), `trip-form.test.tsx` (edição), `src/pages/trip-edit-page.test.tsx` e `src/pages/trip-overview-page.test.tsx` (link).
- **Não verificado:** no navegador e no projeto ligado (RLS e GRANT de coluna já cobrem o update; o limite de 20 objetos por pasta conta cada troca de capa).

### 4.15 Excluir conta (item 1.10, decisão 2.1)

- **Decisão técnica:** manter `profiles` anonimizado (`deleted_at`, "Conta excluída") em vez de trocar as FKs de despesas, partes e acertos. A FK `profiles.id → auth.users` (cascade) saiu; o trigger `on_auth_user_deleted` (`public.handle_deleted_user`) a substitui. Viagem com outros: passa para o editor mais antigo, senão o viewer mais antigo (contas excluídas não herdam). Detalhes e riscos aceitos em `docs/banco.md`, "Excluir conta".
- **Arquivos:** `supabase/migrations/20261206000001_delete_account.sql`; `supabase/functions/delete-account/` (`handler.ts` com a regra, `index.ts` para o Deno); `deleteAccount` no `AuthProvider`; seção "Excluir conta" em `src/pages/account-page.tsx`; aviso "Sua conta foi excluída." no Início (`src/features/auth/account-deleted.ts`); `profiles.deleted_at` em `src/types/database.ts`.
- **Validação local (28/11/2026):**
  - `supabase/tests/delete-account.test.ts` (PGlite, 12 testes): transferência para o editor mais antigo e para o viewer, membro sem movimentação sai, viagem só dela apagada (inclusive quando só sobrou outra conta excluída), histórico financeiro com saldos iguais antes e depois, núcleo com despesa conjunta paga por outro, owner com histórico, não autorizado (authenticated não apaga `auth.users`, não escreve `deleted_at`, sem EXECUTE na função), `SECURITY DEFINER` com `search_path` vazio.
  - `supabase/tests/delete-account-function.test.ts` (8 testes): só o usuário do token, 401 sem token ou com token inválido, 403 senha errada, 429 limite do Auth, 400 sem senha, 500 em falha, falha no Storage não desfaz, CORS.
  - `src/features/auth/delete-account.test.tsx` e `src/pages/account-page.test.tsx`: chamada da função, saída local só com sucesso, mensagens de 403/429/401/500/rede, tela fechada por padrão, sem senha não envia, carregando, erro e sucesso indo para o Início com o aviso.
  - Testes antigos que documentavam o bloqueio (`lifecycle.test.ts` M3 e `finance.test.ts`) passaram a conferir o comportamento novo.
  - `npm run typecheck`, `npm run lint` e `npm run format:check`: sem erros. `npm test`: 1841 testes passaram, em 116 arquivos. Revisão do `code-reviewer`: nada Crítico nem Alto; corrigidos os dois Médios (corrida entre duas exclusões, resolvida com `pg_advisory_xact_lock`; teste do núcleo com despesa conjunta) e os Baixos de saída da sessão, 429 e órfãos na exclusão pelo painel. Ficaram como Baixo aceito: CORS `*` (auth por Bearer) e `supabase-js@2` sem versão menor fixa na função. `npm run build`: concluído, sem aviso de chunk.
- **Não verificado:** migration e função no projeto ligado (passos do usuário no item 1.10); a Edge Function não roda no Vitest (só o `handler.ts`); remoção real dos arquivos pela Storage API; se o `storage.objects` do projeto ainda tiver FK para `auth.users` (versões antigas do Storage), o DELETE do usuário falharia; não conferido no navegador.

### 4.16 Ajustes no Início e nas prévias (29/11/2026)

- Pedido do produto. Na sidebar, "Caderno de viagens" ficou colado ao logotipo (o `min-h-11` da marca já dava o respiro).
- O Início logado saúda pelo primeiro nome do perfil ("Boa noite, Ana."); sem perfil, só a saudação.
- A seção da próxima viagem diz quanto falta, sem repetir o destino (que já está no cartão). Até 30 dias, o título é "Viagem se aproximando", com "Faltam 12 dias" ou "É amanhã" no rótulo. Com mais de 30 dias, o título é "Próxima viagem", com a contagem. No dia, o título é "Boa viagem!". Em andamento, é "Você está viajando". Usa `nextTripHeadline` (`src/features/trips/next-trip-headline.ts`).
- Um gato à direita da saudação: `gato-dormindo-mala` à noite, `gato-janela-aviao` de dia. O estado vazio do Início logado ficou só com o ícone (um gato por tela).
- A pré-visualização de exemplo ficou só para visitantes. Saíram o cartão e o índice dos cadernos do Início logado, além da seção de exemplo de Viagens. Também saíram os textos "No exemplo…" das abas de `/viagens/exemplo`.
- Testes: `next-trip-headline.test.ts` e `home-dashboard.test.tsx`.

### 4.17 Página Conta e confirmação ao sair (29/11/2026)

- Pedido do produto. A Conta virou blocos: um cartão de perfil (iniciais, nome e e-mail), "Preferências" (Aparência) e "Segurança" (Senha e Sair). Cada ajuste é uma linha, com título e explicação à esquerda e o controle à direita. "Excluir conta" ficou num quadro com borda de alerta.
- "Sair" abre o `ConfirmDialog` ("Sair da sua conta?", "Sim, sair"). Se o servidor recusar, o diálogo continua aberto com o aviso.
- Testes em `src/pages/account-page.test.tsx`: Cancelar não sai, confirmar sai, e a falha mantém o diálogo.

### 4.18 Roteiro, Lugares e entrada no Início (29/11/2026)

- Pedido do produto. Depois de entrar, o app abre no Início (`DEFAULT_AFTER_SIGN_IN = '/'` em `src/lib/safe-redirect.ts`), e não mais em Viagens. Convite pendente e `?next=` continuam valendo.
- **Lugar novo sem sair do roteiro:** "Criar lugar novo" no formulário do item abre um modal (`QuickPlaceForm`: busca, nome, categoria e endereço). O lugar é salvo em Lugares e já fica escolhido no item. Antes, o botão levava para a aba Lugares.
- **Horário:** `TimeField` (`src/components/time-field.tsx`) substituiu o `<input type="time">` nativo. É um campo digitável com lista (combobox, como no Google Agenda): aceita "9", "930", "9h30" e "21:05" e grava `HH:MM` ao sair do campo (leitura em `src/lib/time-text.ts`). Clicar no campo ou no relógio, ou a seta para baixo, abre a lista de 15 em 15 minutos. No Fim, a lista começa depois do início, mostra a duração de cada opção e já destaca 1 h depois. Setas, Enter e Esc funcionam; clique fora fecha.
- **Conflito de horário:** dois itens no mesmo dia com horários que se cruzam geram aviso no formulário ("Este horário bate com …"), sem impedir de salvar. Na lista, o cartão mostra "Horário bate com outro item deste dia". Intervalos `[início, fim)`: encostar não conta, sem fim vale 1 minuto, fim menor que o início vai até o dia seguinte. Regra em `src/features/itinerary/data/itinerary-conflicts.ts`.
- **Tipo de atividade criado pelo grupo:** o select de Tipo tem "Novo tipo…", que abre um modal pequeno (`NewKindForm`, `Modal size="sm"`) pedindo um nome de até 40 caracteres. O tipo criado já fica escolhido; um nome igual a um tipo existente (ex.: "refeição") reusa esse tipo. Há também um grupo "Criados nesta viagem" com os nomes já usados. Grava `kind = 'other'` e `kind_label` (migration `20261207000001_itinerary_custom_kind.sql`). No cartão, o nome aparece ao lado do ícone.
- Exemplo do título trocado para "Ex.: Passeio de barco ao pôr do sol".
- **Sugestões de um testador (29/11/2026), três feitas:**
  - O fim acompanha o início mantendo a duração (10:00–11:00 com início 12:00 vira 12:00–13:00). Mudar o fim ou usar um atalho redefine a duração; "Limpar horário" zera.
  - Ao salvar com erro, a tela rola suavemente até o primeiro campo com erro (centralizado, fora da barra fixa) e o foca. Vale para Roteiro, Lugar, Diário e Viagem (`scrollToFirstError`, com `shouldFocusError: false`). O formulário de despesa ficou como estava, porque tem tratamento próprio para o erro de grupo.
  - Escolher um lugar salvo com o título vazio põe o nome do lugar no título. Enquanto a pessoa não editar, trocar ou tirar o lugar acompanha; um título digitado nunca é trocado.
  - Diário em grade de cartões com resumo e página própria para cada memória: feito em 29/11/2026 (ver `docs/design-system.md`, "Diário"). Só a capa de cada memória é assinada na grade; a página assina todas as fotos. O mosaico de 4 fotos com "+N" saiu. Conferido no navegador com o Supabase local (memórias de teste criadas lá).
  - Datas do Diário limitadas à viagem: feito em 01/12/2026 (item 4.23). Não feitos: lugar como primeiro campo e título montado com tipo e hora (preferimos o título primeiro e só o nome do lugar como sugestão). Os campos continuam marcados com "(opcional)" em vez de `*` nos obrigatórios.
- **Lugares:** painel no topo com "N de M lugares visitados", barra de progresso, "Adicionar lugar" e os filtros. Cada lugar virou um cartão, com o marcador de visitado (44px) à esquerda, nome e categoria no meio e as ações à direita. Os grupos têm título serifado com a contagem ao lado.
- Evidência: `npm test` com 1892 testes passando (123 arquivos); `tsc -b` e `oxlint` sem erros. A migration foi aplicada só no Supabase local (`supabase migration up`), e o fluxo foi conferido no navegador contra ele.
- **Migration aplicada no projeto ligado em 29/11/2026** (`npx supabase db push --remote`, só `20261207000001` pendente no `--dry-run`). Conferido com `supabase db query --remote --read-only`: a coluna `kind_label` e o check `itinerary_items_kind_label_valid` existem. O frontend já pode ser publicado.

### 4.19 Visão geral como painel (30/11/2026)

- Pedido do produto, a partir da referência "Dash de planejamento de viagem", só com dados que o app já tem: Reservas virou "Lugares a visitar" e Mala virou "Acertos". Detalhe em `docs/design-system.md`, "Visão geral (painel)".
- Saíram o índice dos cadernos e "Sobre a viagem". Entraram cabeçalho com selo de tempo, cinco números, Roteiro dia a dia, Gastos por categoria, Lugares a visitar, Acertos e uma dica automática. Código em `src/features/trips/overview/`. O percentual do orçamento virou `budgetUsage` (`src/features/finance/budget.ts`), usado também pelo Financeiro.
- Revisão do `code-reviewer`: sem Crítico nem Alto. Corrigidos os Médios (estouro decidido em centavos, dica de dia vazio só para quem edita, fórmula única) e os Baixos de leitor de tela, exemplo com "—" em Pessoas e nome de teste. Ficou como está: o papel é lido três vezes (`useMyTripRole` e os snapshots), e nome e destino repetem o `h1` do `TripLayout`, como pedido no layout aprovado.
- Evidência: `npm test` com 1964 testes passando (127 arquivos); `typecheck`, `lint` e `format:check` sem erros. Não conferido no navegador.

### 4.20 Auditoria de interface com a skill ui-ux-pro-max (30/11/2026)

- Auditoria do app inteiro em `docs/auditoria-uiux.md` (10 achados: 1 Alto, 5 Médios, 4 Baixos). A usuária aprovou corrigir todos; detalhes das regras em `docs/design-system.md` ("Barras fixas e foco", "Movimento reduzido", "Campos", "Sair sem salvar", "Nomes longos").
- Corrigido: foco do teclado sob as barras fixas (`scroll-padding` no `<html>`), esqueleto piscando com movimento reduzido, placeholder e "Escolher ida e volta" com 4,11:1, caixas de seleção em lavanda abaixo de 3:1, canhoto do bilhete com 10px, nomes cortados no Financeiro, erro da viagem sem `h1`, cadernos sem sinal de rolagem, senha sem botão de mostrar (`PasswordInput`) e formulários sem aviso ao sair sem salvar (`UnsavedChangesGuard`).
- Revisão do `code-reviewer`: um Alto corrigido (excluir despesa ou viagem com o formulário alterado abria "Sair sem salvar?" depois de excluir; agora essas navegações levam `SKIP_UNSAVED_GUARD`). Médios corrigidos: fechar a aba durante o envio volta a pedir confirmação (`submitting`), e há teste com um formulário real (`place-screen.test.tsx`: salvar não pergunta; cancelar com alterações pergunta). Baixos corrigidos: campos salvos voltam a "sem alterações" quando só a capa falha, e o caderno atual para a 40px da borda esmaecida. O foco do botão de senha usa o anel global (`:focus-visible`), como os demais.
- Evidência: `npm test` com 1977 testes passando (129 arquivos); `typecheck`, `lint` e `format:check` sem erros. Não conferido no navegador.
- **Falta conferir no app:** Tab e Shift+Tab no celular dentro de uma viagem (nada atrás das barras), o esmaecimento dos cadernos em 375px e o aviso "Sair sem salvar?" num formulário real.

### 4.21 Diário como caderno (30/11/2026)

- Pedido do produto: a aba Diário deixou de ser uma grade de cartões e virou um caderno. Cada dia é uma folha pautada, com furos, linha de margem e as memórias escritas uma abaixo da outra; as fotos entram como colagem de polaroides (1, 2 ou 3, com "+N"). Detalhe em `docs/design-system.md`, "Diário como caderno" e "Colagem de fotos".
- Código: `src/features/journal/ui/journal-collage.tsx` (novo), `journal-entry-card.tsx` e `trip-journal.tsx`; utilitário `.paper-ruled` em `src/index.css`. A página da memória não mudou.
- Conferido no navegador (30/11/2026, app local contra o banco real, viagem com memórias de 1 e 2 fotos): folha em 1280, 768 e 375px, modos claro e escuro, sem rolagem lateral e sem erros no console. Ajustes feitos na conferência: a pauta passou a ser só do bloco de texto (antes as linhas cortavam as letras) e a assinatura deixou de quebrar no meio no celular. A colagem com 3 ou mais fotos só foi conferida nos testes (não havia memória assim).
- Depois (30/11/2026): "Continuar lendo" abre o resto do texto na própria folha (pedido do produto, no lugar de modal). Conferido no navegador: expande sem sair da aba, com área de toque de 44px.
- Evidência: `npm test` com 1979 testes passando (129 arquivos); `typecheck`, `lint` e `format:check` sem erros.

### 4.22 Carrossel de fotos no Diário e animações pelo site (01/12/2026)

- Pedido do produto. As fotos da colagem do Diário não levam mais à página da memória: cada polaroide abre um carrossel ali mesmo (`JournalPhotoDialog` reescrito: foto deslizando, miniaturas, setas, teclado e gesto de deslizar). As fotos fora da colagem só são assinadas quando o carrossel abre. A página da memória usa o mesmo carrossel.
- Animações em todo o site, todas desligadas com "reduzir movimento": entrada de páginas e abas, listas em cascata, cartões que sobem no hover, barras que crescem, gatos flutuando, diálogos com "pulo" e botões que afundam. Detalhe em `docs/design-system.md`, "Movimento".
- Testes novos em `trip-journal.test.tsx`: abrir o carrossel pela colagem sem trocar de página, miniaturas, deslizar e assinatura das fotos fora da colagem.
- Não conferido no navegador.

### 4.23 Diário por datas e só nos dias da viagem (01/12/2026)

- Pedido do produto: o Diário fica em ordem de data (Dia 1 primeiro) e só aceita memórias nos dias da viagem.
- Banco: migration `20261208000001_journal_day_in_trip.sql` troca a janela de ±1 ano por `start_date..end_date` (mesmo erro `journal_day_out_of_window`, conferido no INSERT e quando o dia muda). Aplicada no projeto ligado em 01/12/2026 (`supabase db push --remote`), antes do frontend.
- Frontend: fileira de dias `JournalDayNav` no topo (pula até a folha ou abre "Escrever neste dia"), dia do formulário como lista só com os dias da viagem (`journalDayOptions`), folhas em ordem crescente com "Ver mais dias". Detalhe em `docs/design-system.md`.
- Testes: `supabase/tests/journal.test.ts` (dias fora da viagem recusados), `journal-form-schema.test.ts`, `journal-screen.test.tsx`, `group-journal.test.ts` e `trip-journal.test.tsx` (fileira de dias).
- Não conferido no navegador.
- Depois (01/12/2026): viagens longas. A fileira de dias esmaece as bordas, ganha setas no `sm+`, abre no dia de hoje durante a viagem e mostra o nome do mês a partir de 32 dias. `useOverflowEdges` saiu da barra de cadernos para `src/hooks/use-overflow-edges.ts`. Testes em `trip-journal.test.tsx` (meses e dia de hoje). Não conferido no navegador.

### 4.24 Política de privacidade (01/12/2026)

- Pedido do produto antes de abrir o site a outras pessoas (LGPD). Página pública `/privacidade` (`src/pages/privacy-page.tsx`), com link no cadastro ("Ao criar a conta, você concorda…") e no fim da página Conta.
- Conteúdo: responsável ("equipe do Gato a Bordo") e e-mail de contato (`PRIVACY_CONTACT_EMAIL`, escolhido pela usuária), dados guardados, finalidade e base legal (art. 7º, V), quem vê o quê, serviços de terceiros (Supabase em `us-west-2`, Netlify, Google Maps, Unsplash) e transferência internacional, o que fica no navegador, direitos, o que acontece ao excluir a conta (conforme `20261206000001_delete_account.sql`), segurança, idade e mudanças.
- **Decisões a confirmar pelo produto:** prazo de resposta de 15 dias e app para maiores de 18 anos (menores com autorização de um responsável). Se um serviço novo entrar no app, ou o que a exclusão de conta apaga mudar, a página precisa mudar junto (e a data no topo).
- Testes: `src/app/router.test.tsx` (rota pública, seção de exclusão e links `mailto:`). Conferido no navegador: página e link no cadastro, sem erros no console.

### 4.23 Endereço curto nos Lugares (01/12/2026)

- Pedido do produto: ao escolher um lugar na busca do Google, o endereço fica só com rua, número, bairro e CEP (ex.: "Rua 12 de Agosto, 901 - Planalto, 62320-000"). `shortAddress` em `src/lib/google-places.ts`; sem rua (parque, praia), mantém o endereço completo. Lugares já salvos não mudam.
- Testes em `src/lib/google-places-service.test.ts`. Não conferido no navegador (a montagem depende das partes que o Google devolve para cada lugar).

### 4.25 Pessoas fora do app nas despesas (01/12/2026)

- Pedido do produto: "minha mãe não vai saber usar". A proposta inicial era um participante sem conta, com nome, saldo e acertos registrados por alguém do grupo. A usuária escolheu **só um contador por despesa**: sem nome, sem saldo e sem acertos. Por isso não houve decisão sobre confirmar acertos nem sobre vincular a uma conta depois.
- Banco: migration `20261209000001_expense_outside_people.sql` (aplicada em 04/12/2026: item 1.12). Ela cria `expenses.extra_people` e `p_extra_people` nas RPCs de despesa. Frontend: campo "Pessoas fora do app" na divisão igual, resumo da divisão e "+N fora do app" na lista. No motor, a parte de fora fica com quem pagou (`outsideCents`). Detalhe em `docs/financeiro.md`, "Pessoas fora do app".
- Revisão do `code-reviewer`: sem Crítico nem Alto. Corrigidos:
  - (3.1) `update_expense` sem o parâmetro mantém a contagem, para que uma aba antiga não a apague.
  - (3.2) Tradução de `invalid_extra_people`.
  - (3.4) Testes de conta conjunta, troca de modo, edição e linha da lista.
  - Baixos: texto da dica, "+N" antes de "pago por" para não ser cortado, e um comentário.
- Ficou para o produto (3.3): "Seu custo na viagem", "Minha parte" e "sua parte" não incluem a parte de fora que a pessoa bancou. O saldo e "Pagou × consumiu" incluem.
- Evidência: `npm test` com 2052 de 2053 testes passando. A falha é `google-sign-in.test.tsx`, do trabalho não commitado de outra sessão, e passa quando rodado sozinho (11 de 11). `typecheck`, `lint` e `format:check` passaram sem erros. Não conferido no navegador.

### 4.26 Landing page para visitantes (04/12/2026)

- Pedido do produto: uma página para apresentar o site, sem a barra lateral e com animações. Substitui o Início sem sessão (`HomeWelcome`, `NotebookIndex` e `ExamplePreviewCard` foram removidos). Quem tem sessão continua com o painel e o menu. Detalhe em `docs/design-system.md`, "Landing".
- Testes em `src/features/home/landing/landing.test.tsx`: menu escondido só na landing, links, a conta do almoço e a espera das animações.
- Conferido no navegador (04/12/2026, Chromium): 375, 768 e 1280px, claro e escuro, sem rolagem lateral nem erros no console. Ajustes: o gato deixou de cobrir a paisagem, as pegadas cresceram e o topo não deixa vazio em telas altas. **Falta** conferir no Safari e no Firefox.
