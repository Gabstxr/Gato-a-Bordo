# Frontend: regras transversais

> Parte da documentação do Gato a Bordo (antigo Tripbook). O resumo e as regras gerais estão no [CLAUDE.md](../CLAUDE.md). Ao mudar o comportamento desta área, atualize **este** arquivo.

Regras do app que valem para várias telas. Visual e componentes: [design-system.md](design-system.md). Tempo real no cliente: [tempo-real.md](tempo-real.md). Telas do financeiro: [financeiro.md](financeiro.md).

## Leitura de dados

- **Leituras sem corte silencioso:** o PostgREST corta respostas em 1000 linhas. Listas de viagens, pessoas, grupos, despesas, acertos, lugares, roteiro e diário pedem `{ count: 'exact' }` e passam por `assertComplete` (`src/lib/incomplete-data.ts`), que lança `IncompleteDataError` ("dados incompletos") se `count` > linhas recebidas (sem `count`, 1000 linhas exatas também contam como corte). Nova lista que alimenta cálculo ou pode passar de 1000 deve usar o mesmo helper. `useAsyncResource` expõe o `error` original e `ErrorState` (prop `error`) mostra `INCOMPLETE_DATA_MESSAGE` nesse caso.

## Envio de imagens

- **Imagens enviadas:** capa e fotos do diário passam por `sanitizeImage` (`src/lib/sanitize-image.ts`) antes do upload: confere os magic bytes contra o tipo declarado (JPEG/PNG/WebP) e recodifica via `createImageBitmap` + canvas (descarta EXIF/GPS, lado máximo 4000 px, JPEG 0,9), depois confere o limite de bytes (5 MB capa, 8 MB diário). Falha nunca envia o original. Se o navegador não codifica o tipo pedido (ex.: Safari com WebP), cai para JPEG (fundo branco) e a extensão segue o tipo real. A capa é sanitizada **antes** de criar a viagem: recusa devolve `cover_rejected` e nada é criado; falha só no upload mantém a viagem com aviso. No diário, a foto recusada vai em `failedPhotos`. Nos testes, `src/test/setup.ts` simula canvas e `src/test/fake-image.ts` cria arquivos com magic bytes válidos. Colagem (`clipboard-images.ts`) segue o mesmo caminho, pois valida no envio.

## Erros traduzidos

- Erros novos do banco traduzidos: `too_many_expenses`, `too_many_settlements`, `too_many_settlements_by_user`, `currency_locked`, `too_many_households` (`finance-errors.ts`), `too_many_trips` e `too_many_cover_uploads` (`trips-api.ts`). Não há tela de editar viagem ainda; `currency_locked` só tem mensagem.

## Sessão e convites

- `signOut` e o evento `SIGNED_OUT` (sessão expirada, logout em outra aba) limpam o convite pendente (`clearPendingInvite`); `INITIAL_SESSION` sem sessão não limpa.

## Entrar com o Google

- **Escondido por enquanto (04/12/2026):** o botão, o separador e o trecho da política de privacidade só aparecem com `VITE_GOOGLE_SIGN_IN=true` (`google-enabled.ts`). Ligue depois da configuração do item 1.13 de `docs/PENDENCIAS.md`.
- **Onde:** `GoogleSignIn` (`src/features/auth/google-sign-in.tsx`) fica acima do formulário em Entrar ("Entrar com o Google") e Criar conta ("Continuar com o Google"), com o separador "ou com e-mail". Segue o padrão visual do Google: logo "G" oficial, fundo branco e borda `#747775` no claro, fundo `#131314` e borda `#8E918F` no escuro, pílula de 48px. As cores fixas são exigência da marca, exceção à regra de cores por token. Ao clicar, vira "Abrindo o Google…" e fica desativado; volta ao normal se o navegador restaurar a página da memória (`pageshow` com `persisted`).
- **Ida:** `signInWithGoogle(rawDestination)` no `AuthProvider` chama `signInWithOAuth({ provider: 'google', options: { redirectTo } })`. A volta é sempre `/entrar`, com `?para=` quando a página tinha um válido (`getSafeRedirect` antes de ir, sem `para` se for inseguro, e de novo ao chegar).
- **Volta:** o cliente (`flowType: 'pkce'`, `detectSessionInUrl` padrão) troca o `code` por sessão sozinho e emite `SIGNED_IN`; `/entrar` logado redireciona por `resolvePostAuthDestination`. O convite pendente fica no `localStorage` e sobrevive à ida ao Google (só `SIGNED_OUT` e `signOut` limpam).
- **Erro na volta:** o `AuthProvider` lê o resultado de `client.auth.initialize()`. Se deu erro, a página é `/entrar` (a volta do Google; link de senha recusado fica com `/redefinir-senha`) e a URL tem parâmetros de volta (`error`, `error_code`, `error_description`, `code`, `sb_flow_id`, na query ou no hash), tira esses parâmetros da URL (`replaceState`, como o supabase-js faz com o `code`) e expõe `callbackError`, traduzido por `translateCallbackError` (`auth-errors.ts`): cancelado (`access_denied`), expirado (`bad_oauth_state`, `flow_state_*`, `bad_code_verifier`…), provedor desligado e os códigos do `translateAuthError`; o resto vira "Não deu para concluir a entrada. Tente de novo.". Entrar e Criar conta mostram o erro num `FormAlert`; ele some ao tentar entrar de novo.
- **Perfil:** o trigger `handle_new_user` já usa `full_name`/`name` do Google para o `display_name`. O `avatar_url` não é preenchido (decisão 2.8: sem avatar por enquanto).
- **Configuração (Google Cloud e Supabase):** `docs/PENDENCIAS.md`, item 1.13. Testes em `google-sign-in.test.tsx` e `auth-errors.test.ts`.

## Senha

- **Esqueci a senha:** `/esqueci-senha` chama `resetPasswordForEmail` com `redirectTo` para `/redefinir-senha`. A resposta é sempre "Se existir uma conta…", sem revelar quem tem conta. Com PKCE, o link só funciona no navegador em que o pedido foi feito.
- **Link do e-mail:** `/redefinir-senha` fica fora do `RequireAuth`. O cliente troca o `code` por sessão e emite `PASSWORD_RECOVERY`; o `AuthProvider` guarda `recovering` e só então o formulário aparece (`setNewPassword`). Aberta com `?code=`, a página espera até 4 s pelo evento antes de dizer que o link não vale. Sessão comum sem o link não libera o formulário.
- **Alterar senha (Conta):** `changePassword` confere a senha atual com `signInWithPassword` e depois chama `updateUser`. Erros novos traduzidos: `same_password`, `reauthentication_needed`, `session_not_found`.
- **Convite pendente no navegador:** risco aceito em 28/11/2026 (PENDENCIAS 2.3 e 4.12).

## Editar viagem

- `/viagens/:id/editar` usa o `TripForm` com `defaultValues`, `currentCover` e textos próprios; `onSubmit` recebe `(values, cover, removeCover)`. O papel vem de `useMyTripRole` (owner/editor editam; a RLS confere de novo). `updateTrip` grava os campos e troca a capa: arquivo novo vai para um nome novo (`cover-<timestamp>`) e o antigo só é apagado depois de ligado o novo. `TripCover` do Storage guarda o `path` para isso. Trocar a moeda com despesa ou pagamento volta `currency_locked`. Só para o owner, a mesma tela tem "Excluir viagem" (`DeleteTripSection`, confirma pelo nome): chama a Edge Function `delete-trip` (`deleteTrip` em `trips-api.ts`; 404 = não é mais owner) e volta para `/viagens`.

## Erro ao enviar formulário

- `scrollToFirstError` (`src/lib/scroll-to-error.ts`), usado como `onInvalid` do `handleSubmit` junto com `shouldFocusError: false`: acha o primeiro campo com erro na ordem do formulário (pelo `name`, inclusive aninhado; sem `name`, pelo `aria-invalid` depois de renderizar), foca sem rolar e rola suave até o centro, para não ficar sob a barra fixa. Em uso no Roteiro, Lugar, Diário e Viagem.

## Roteiro (ordem dos itens)

- Roteiro: ao criar ou mudar dia/horário, só o item salvo é encaixado na ordem cronológica (`planDayOrder`); "Ordenar por horário" ordena o dia inteiro.

## Carregamento por rota

- As páginas do router usam `lazy` na forma função (`lazy: async () => ({ Component: (await import('@/pages/x')).X })`); a forma objeto é mutada pelo React Router e quebra um segundo router criado com as mesmas `routes` (testes). Início, 404, erro, guardas e layout da viagem ficam no JS principal. Primeira carga: `PageLoading` (`HydrateFallback`); troca de página: a anterior fica com `aria-busy` no `<main>`; falha no chunk: o `main.tsx` recarrega a página uma vez (`reloadOnceOnChunkError` em `src/lib/chunk-error.ts`, evento `vite:preloadError`, guarda de 10 s em `sessionStorage`, chave `tripbook:chunk-reload-at`); se falhar de novo, cai no `RouteErrorPage`, que registra o erro com `reportError` e, sendo erro de chunk (`isChunkLoadError`), diz "O app foi atualizado. Recarregue para continuar.". O esqueleto `PageLoading` fica num `<main>` com o aviso em `role="status"` fora da área `aria-busy`. Testes em `src/app/route-loading.test.tsx`. Módulos importados pelo JS principal não devem puxar o zod (ver `cover-file.ts` e `unsplash-attribution.ts`). O Supabase tem chunk próprio (`vite.config.ts`). Testes que montam o app usam `renderRoute`/`waitForRouter` (`src/test/render-route.tsx`).

## Estrutura detalhada de `src/`

Complementa a árvore resumida do `CLAUDE.md`.

```
src/
  app/                       # router (exporta `routes` para testes) e AppShell
  components/ui/             # componentes shadcn/ui (base do design system)
  components/                # componentes compostos do app (inclui layout/ e illustrations/, gerados)
  features/auth/             # AuthProvider, useAuth, formulários, RequireAuth, traduções de erro
  features/trips/            # API, hooks (useTrips/useTrip), mapper, schema do formulário, capa, NotebookNav
  features/trips/realtime/   # tempo real: canal por viagem, barramento de mudanças, hooks
  features/home/             # painel (logado) e apresentação (deslogado) do Início
  features/finance/          # motor puro (saldos, divisão, gráficos), data/ e ui/
  features/places/, itinerary/, journal/, members/, theme/
  hooks/                     # hooks compartilhados (useAsyncResource, useConfirmAction…)
  lib/                       # supabase.ts, money.ts, dates.ts, safe-redirect.ts, sanitize-image.ts, incomplete-data.ts
  pages/                     # páginas/rotas
  test/                      # setup do Vitest e fakes (fake-auth, fake-realtime, fake-image…)
  types/database.ts          # tipos do banco (gerados pelo `supabase gen types`; ver docs/banco.md)
supabase/tests/              # harness PGlite + testes de RLS, Storage e Realtime
```
