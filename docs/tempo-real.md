# Tempo real

> Parte da documentação do Gato a Bordo (antigo Tripbook). O resumo e as regras gerais estão no [CLAUDE.md](../CLAUDE.md). Ao mudar o comportamento desta área, atualize **este** arquivo.

Broadcast privado por viagem: o banco avisa, o cliente recarrega.

## Realtime (`supabase/migrations/20261201000001_realtime_broadcast.sql`, aplicada)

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
- **Aplicar** (exige autorização do usuário): `npx supabase db push --remote`. Já aplicada no projeto ligado em 26/11/2026; vale para um projeto novo.
- **Conferência depois do push** (projeto ligado: as checagens da migration passaram; o passo 1 é do usuário no painel):
  1. No painel, em Realtime → Settings, desligar "Allow public access" para exigir canais privados. **Feito:** o usuário mostrou o painel em 28/11/2026 com "Allow public access to channels" desligado e o Realtime ligado.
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

## Tempo real (frontend, `src/features/trips/realtime`)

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
- Testes: `src/test/fake-realtime.ts` (canal e cliente falsos); `realtime-refresh.test.tsx` cobre tópico privado, filtro por tabela, coalescência, sem skeleton, reconexão, limpeza (StrictMode) e ausência de assinatura no exemplo/sem configuração. Testado no navegador contra o Realtime real em 26/11/2026: duas abas no Roteiro, mudança refletida em ~1,5 s.
