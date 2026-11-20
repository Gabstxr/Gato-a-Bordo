---
name: design-to-code
description: Transforma um link ou referência do Figma em interface React do Tripbook, usando o Figma MCP e o design system existente, com validação de responsividade e fidelidade visual. Use quando o usuário fornecer um link figma.com ou pedir para implementar uma tela a partir de um design.
---

# Design → código

## 1. Receber a referência
- Obtenha o link do Figma (com `node-id`) ou a referência visual. Sem link, peça um ou use as capturas fornecidas, deixando claro que não houve consulta ao Figma.

## 2. Consultar o Figma MCP
- Delegue ao `figma-specialist`. Ele verifica se o Figma MCP está conectado e consulta frames, componentes, variáveis e captura de tela.
- Se o MCP não estiver conectado, registre isso no resultado e siga só com as capturas. Não invente valores.

## 3. Analisar componentes e tokens
- O `figma-specialist` entrega a especificação: tokens (valor → token existente), árvore de componentes, estados, responsividade e acessibilidade.

## 4. Conferir o design system existente
- Compare com `src/components/ui`, o `tailwind.config` e as variáveis CSS.
- Decida, para cada item: **reutilizar**, **estender** (nova variante/prop) ou **criar**. Tokens novos só com justificativa.

## 5. Planejar componentes
- Defina a hierarquia, as props tipadas e as fontes de dados (hooks/queries).
- Liste os estados obrigatórios: carregando, erro, vazio, sucesso.

## 6. Implementar no frontend
- Delegue ao `frontend-developer`, anexando a especificação completa e o plano.

## 7. Validar
- **Responsividade:** 375px, 768px, 1280px, sem rolagem horizontal.
- **Fidelidade:** o `figma-specialist` compara a implementação com o design (captura da tela implementada × `get_screenshot`) e lista divergências objetivas.
- **Acessibilidade:** teclado, foco, rótulos e contraste.
- Rode `typecheck`, `lint` e os testes existentes. Depois, revisão pelo `code-reviewer`.
- Relate as divergências restantes e se foram aceitas ou corrigidas.
