---
name: new-feature
description: Workflow completo para implementar uma nova funcionalidade no Tripbook — requisitos, análise da arquitetura, plano, delegação aos agentes, implementação, testes, revisão e documentação. Use ao iniciar qualquer funcionalidade que envolva mais de um arquivo ou camada.
---

# Nova funcionalidade

Você é o coordenador. Siga as etapas em ordem; não pule testes nem revisão.

## 1. Compreender requisitos
- Reescreva o pedido como critérios de aceite verificáveis ("Dado / Quando / Então").
- Liste perguntas abertas. Se uma delas mudar o que será construído, pergunte ao usuário antes de seguir.

## 2. Analisar a arquitetura existente
- Leia o `CLAUDE.md`, o arquivo da área em `docs/` ("Documentação por área") e localize código relacionado (Grep/Glob): componentes, hooks, tabelas, políticas RLS, testes.
- Identifique o que pode ser reaproveitado e o que precisa mudar em cada camada (UI, estado, banco, permissões).

## 3. Definir o plano
- Passos pequenos e ordenados, com os arquivos de cada um.
- Marque dependências: banco → tipos gerados → frontend.
- Identifique riscos: segurança, dados financeiros, migração de dados existentes.

## 4. Identificar agentes
Use a tabela de delegação do `CLAUDE.md` (seção "Como os agentes trabalham juntos"). Delegue apenas o que justifica um agente; faça você mesmo as tarefas pequenas.
- Subtarefas **independentes** (sem arquivos em comum e sem depender uma da outra) podem rodar em paralelo.
- Cada delegação inclui: objetivo, arquivos/área, critérios de aceite e o que já foi decidido.

## 5. Implementar
- Banco primeiro (`backend-engineer`), depois tipos e frontend (`frontend-developer`). Com design do Figma, rode antes a skill `design-to-code`.
- Integre os resultados e resolva conflitos entre as partes.

## 6. Testar
- Rode os scripts existentes: `typecheck`, `lint`, `test` (os que existirem no `package.json`).
- Peça ao `qa-engineer` a validação dos fluxos afetados, incluindo permissões entre usuários se houver dados compartilhados.
- Testes que falharem voltam para correção (via `debugger`, se a causa não for óbvia).

## 7. Revisar
- Peça ao `code-reviewer` a revisão do diff.
- Corrija os itens Crítico e Alto; justifique qualquer item não corrigido.
- Depois das correções, rode os testes novamente.

## 8. Documentar
- Atualize o arquivo da área em `docs/` se mudaram modelo de dados, telas ou regras; o `CLAUDE.md` só se mudaram convenções, comandos ou regras gerais.
- Resumo final ao usuário: o que foi feito, arquivos, migrations, comandos de teste com resultado real, apontamentos da revisão e pendências.

**Não declare a funcionalidade pronta sem evidência de testes executados.**
