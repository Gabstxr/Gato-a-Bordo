---
name: debug-workflow
description: Processo estruturado para investigar e corrigir um erro no Tripbook — capturar, reproduzir, investigar logs, achar a causa raiz, corrigir, testar e documentar a prevenção. Use quando houver erro, exceção, teste quebrado, falha de build ou comportamento inesperado.
---

# Workflow de depuração

Para erros não triviais, delegue ao agente `debugger`. Um erro óbvio de uma linha pode ser resolvido diretamente, seguindo as mesmas regras.

## 1. Capturar o erro
- Mensagem exata, stack trace, comando/fluxo, ambiente, frequência (sempre/intermitente) e desde quando ocorre.

## 2. Reproduzir
- Menor passo a passo possível. Se der, escreva um teste automatizado que falha.
- Sem reprodução, não há correção confiável: registre o que foi tentado.

## 3. Investigar logs
- Console do navegador, aba de rede (status e corpo das respostas do Supabase), saída do terminal e logs do Supabase.
- Mudanças recentes: `git log -p -- <arquivo>`, `git diff`, `git blame`.
- Códigos comuns do Supabase: `42501` (RLS/permissão), `23505` (unique), `23503` (FK), `PGRST116` (nenhuma linha em `.single()`).

## 4. Identificar a causa raiz
- Liste as hipóteses e elimine-as com evidência. Pergunte "por quê?" até chegar a algo que, corrigido, impede o erro.

## 5. Corrigir
- Correção mínima, só no escopo do erro.
- Proibido: `catch` genérico, remover validações, desabilitar RLS, `@ts-ignore`.

## 6. Testar
- Repita a reprodução (deve passar) e rode a suíte relacionada para checar regressões. Registre comandos e saídas reais.

## 7. Documentar a prevenção
- Teste de regressão adicionado e/ou proposta de validação, tipo, constraint ou regra de lint.
- Se for um padrão recorrente, adicione uma nota curta ao arquivo da área em `docs/` (ou ao `CLAUDE.md`, se for regra geral).
