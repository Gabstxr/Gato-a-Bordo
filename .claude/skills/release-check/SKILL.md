---
name: release-check
description: Checklist de pré-publicação do Tripbook — lint, testes, build, erros de TypeScript, revisão de segurança e avaliação de mudanças no banco, terminando com um checklist de publicação baseado em evidências. Use antes de um deploy, merge na branch principal ou entrega.
disable-model-invocation: true
---

# Release check

Execute cada etapa e registre **comando, código de saída e trecho real da saída**. Só rode scripts que existam no `package.json`. Se um script não existir, marque a etapa como ⚠️ "script ausente"; não invente comando.

## 1. Lint
`npm run lint`

## 2. Testes
`npm test` (ou `npm run test`, conforme o `package.json`). Se o runner abrir em modo watch, use o modo de execução única do runner (ex.: `npm test -- --run` no Vitest).

## 3. Build
`npm run build`

## 4. Erros de TypeScript
`npm run typecheck`, se existir. Caso contrário, confirme que o `build` executa `tsc` (ex.: `tsc -b && vite build`).

## 5. Revisão de segurança
- Delegue ao `code-reviewer` a revisão do diff desde a última release (`git diff <tag-anterior>...HEAD`).
- Procure segredos: Grep por `service_role`, `SUPABASE_SERVICE`, `sk_live`, `-----BEGIN`, `password=` em arquivos versionados. Confirme que `.env*` (exceto `.env.example`) está no `.gitignore`.
- Confirme que só `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são expostas ao cliente.

## 6. Mudanças no banco
- Liste as migrations novas em `supabase/migrations/` desde a última release.
- Para cada uma: tabelas novas têm RLS e políticas? Há operação destrutiva (`DROP`, `TRUNCATE`, mudança de tipo, `DELETE`)? É reversível? Precisa de backfill?
- **Não aplique migrations.** Apresente o comando de aplicação para o usuário executar e autorizar.

## 7. Checklist de publicação
Apresente a tabela final:

| Item | Status | Evidência |
|---|---|---|
| Lint | ✅/❌/⚠️ | saída |
| Testes | ✅/❌/⚠️ | X passaram, Y falharam |
| Build | ✅/❌/⚠️ | saída |
| TypeScript | ✅/❌/⚠️ | saída |
| Segurança | ✅/❌/⚠️ | resumo da revisão |
| Migrations | ✅/❌/⚠️ | lista e riscos |

Veredito: **pronto para publicar** somente se não houver ❌ e todos os ⚠️ estiverem justificados.
