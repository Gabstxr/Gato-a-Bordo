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
