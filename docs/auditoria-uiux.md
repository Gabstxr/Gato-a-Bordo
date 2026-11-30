# Auditoria de interface (ui-ux-pro-max), 30/11/2026

Auditoria do app inteiro com a skill `ui-ux-pro-max` (`scripts/search.py`, domínios `ux` e `chart`, mais `references/pro-rules.md`). O `docs/design-system.md` prevalece: sugestões da skill que o contradizem ficaram de fora (lista no fim).

Feita por leitura do código e cálculo de contraste (WCAG 2.1), sem navegador. Severidade: **Alta** (falha WCAG AA ou perda de dados provável), **Média** (regra da skill com impacto real), **Baixa** (polimento).

**Situação (30/11/2026):** os 10 achados foram corrigidos, com aprovação da usuária. Ver `docs/PENDENCIAS.md`, item 4.20.

## Resumo

| #   | Achado                                                 | Severidade | Telas                                               |
| --- | ------------------------------------------------------ | ---------- | --------------------------------------------------- |
| 1   | Foco do teclado some sob as barras fixas               | Alta       | todas no celular; abas da viagem                    |
| 2   | Formulários perdem o que foi digitado sem avisar       | Média      | nova/editar viagem, despesa, roteiro, lugar, diário |
| 3   | Esqueleto pisca com "reduzir movimento" ligado         | Média      | todas que carregam dados                            |
| 4   | Placeholder e "Escolher ida e volta" abaixo de 4,5:1   | Média      | todos os formulários; nova/editar viagem            |
| 5   | Sem botão de mostrar senha                             | Média      | entrar, criar conta, redefinir senha, Conta         |
| 6   | Caixa de seleção marcada em lavanda abaixo de 3:1      | Média      | Financeiro (despesa e casais/famílias)              |
| 7   | Texto de 10 px no canhoto do bilhete                   | Baixa      | Início logado, Viagens                              |
| 8   | Fileira de cadernos rola sem indicar que há mais       | Baixa      | abas da viagem no celular                           |
| 9   | Nomes cortados só aparecem inteiros no `title` (hover) | Baixa      | Financeiro, barra lateral                           |
| 10  | Erro ao carregar a viagem sem `h1`                     | Baixa      | viagem (erro)                                       |

## Conferido e sem achado

- **Cores:** nenhum texto em `primary`, `lagoon` ou `terracotta-deco`; nenhum hex solto nos componentes. Pares do design system recalculados e conferidos.
- **Alvos de toque:** todos os botões `size="sm"` e `size="inline"` levam `min-h-11`; filtros, cadernos, menu inferior, barra lateral, submenu de viagens e rádios (rótulo inteiro clicável) têm ≥ 44px.
- **Títulos:** um `h1` por tela (`PageHeader`, `TripLayout`, telas de auth); abas com `h2` (`TripTabHeader`) e seções com `h3`/`h4` em ordem. Exceção: item 10.
- **Estados:** carregando (esqueleto com `aria-busy` e texto `sr-only`), erro (`ErrorState` com "Tentar de novo"), vazio (`EmptyState`) e sucesso (`NoticeBanner`, região `status`) presentes em todas as telas com dados.
- **Formulários:** `FormField` liga rótulo, dica e erro por `aria-describedby`; erro abaixo do campo; foco vai ao primeiro erro (`scroll-to-error`, RHF); `autoComplete` e `inputMode` certos em e-mail, senha e valores; botões mostram "Salvando…" só durante o envio.
- **Gráficos:** barras com valor escrito ao lado, legenda com texto, "Ver como tabela" em `details` com `caption`; nada depende só da cor.
- **Teclado e diálogos:** link "Pular para o conteúdo"; `Modal`, `ConfirmDialog`, pagamento e galeria usam `<dialog>` com `showModal` (foco preso, Esc, foco volta a quem abriu); galeria troca foto com as setas.
- **Movimento:** reset global em `prefers-reduced-motion`; rolagem suave para o erro respeita a preferência; transição de tema desligada. Exceção: item 3.
- **Responsivo:** `viewport` sem bloqueio de zoom; nenhuma largura fixa maior que a tela; só a tabela dos gráficos rola na horizontal, dentro do próprio bloco.

## Achados por tela

### Todas as telas (layout)

**1. Foco do teclado some sob as barras fixas — Alta**

- Onde: `src/components/layout/mobile-header.tsx:6` (cabeçalho `sticky`, 56px), `src/pages/trip-layout.tsx:98` (barra de cadernos `sticky top-14`, ~61px), `src/components/layout/bottom-nav.tsx:14` (menu inferior `fixed`, 72px). Não há `scroll-padding` em `src/index.css`.
- Regra: skill `ux` "Focus Not Obscured" e `pro-rules.md` ("Sticky UI and overlays do not obscure keyboard focus"); WCAG 2.2 2.4.11 (AA).
- Problema: com Shift+Tab, o navegador rola o item focado até a borda de cima, e ele fica inteiro atrás do cabeçalho (e, na viagem, também da barra de cadernos, ~117px). Indo para baixo, o mesmo acontece com o menu inferior.
- Correção: em `src/index.css`, `html { scroll-padding-top: 3.5rem; scroll-padding-bottom: calc(var(--spacing-bottom-nav) + env(safe-area-inset-bottom)); }` só abaixo de `lg`, e somar a altura da barra de cadernos nas páginas da viagem (`html:has([data-notebook-bar])`, com o atributo na `div` sticky). No `lg`, só a barra de cadernos.

**3. Esqueleto pisca com "reduzir movimento" ligado — Média**

- Onde: `src/components/ui/skeleton.tsx:6` (`animate-pulse`) e o reset em `src/index.css:227`.
- Regra: skill `ux` "Reduced Motion" e "Loading Indicators" (sem cintilação).
- Problema: o reset deixa `animation-duration: 0.01ms`, mas a animação continua `infinite`. O `pulse` passa a ser amostrado num ponto aleatório a cada quadro, e a opacidade salta entre 50% e 100%: o esqueleto pisca, pior que a animação original. Afeta também o gato do "Carregando viagem" (`trip-layout.tsx:186`).
- Correção: `motion-safe:animate-pulse` no `Skeleton` e `animation-iteration-count: 1 !important` no reset global.

**4. Placeholder abaixo de 4,5:1 — Média**

- Onde: `src/components/ui/input.tsx:7` (`placeholder:text-muted-foreground/80`), usado por todos os campos.
- Regra: skill `ux` "Color Contrast" (4,5:1); design system "todo texto usado passa de 4,5:1".
- Medido: 4,11:1 sobre `card` no claro (5,18 no escuro).
- Correção: `placeholder:text-muted-foreground` (6,61:1).

### Entrar, criar conta, esqueci e redefinir senha, Conta

**5. Sem botão de mostrar senha — Média**

- Onde: `src/features/auth/sign-in-form.tsx:57`, `src/features/auth/sign-up-form.tsx:82`, `src/features/auth/password-change-form.tsx:67,84,95` (redefinir senha e Conta) e `src/pages/account-page.tsx:199` (excluir conta).
- Regra: skill `ux` "Password Visibility" (Média) e `pro-rules.md` ("Authentication allows password managers and paste").
- Correção: componente `PasswordInput` em `src/components/` (campo + botão-ícone de 44px `Eye`/`EyeOff`, `aria-pressed`, rótulo "Mostrar senha"), usado nos seis campos. Colar e gerenciador de senhas já funcionam.

### Nova viagem e editar viagem

**4b. "Escolher ida e volta" abaixo de 4,5:1 — Média**

- Onde: `src/features/trips/date-range-field.tsx:111` (`text-muted-foreground/80`).
- Medido: 4,11:1 sobre `card`. É o texto do botão, não um placeholder.
- Correção: `text-muted-foreground`.

**2. Formulário perde o que foi digitado sem avisar — Média** (vale também para despesa, roteiro, lugar e diário)

- Onde: `src/features/trips/trip-form.tsx`, `src/features/finance/ui/expense-form/expense-form.tsx:220`, `src/features/itinerary/ui/itinerary-item-form.tsx:529`, `src/features/places/ui/place-form.tsx:209`, `src/features/journal/ui/journal-entry-form.tsx:220` (links "Cancelar"), além de menu, cadernos, voltar do navegador e fechar a aba. Nenhum `useBlocker` ou `beforeunload` no projeto.
- Regra: skill `ux` "Unsaved Changes Warning" (Alta na skill). Fica Média aqui porque os formulários são curtos, exceto o Diário (texto longo e fotos).
- Correção: hook `useUnsavedChangesGuard(isDirty)` em `src/hooks/`: `useBlocker` do React Router mais `beforeunload`, só com `isDirty` e nunca depois de salvar; o aviso usa o `ConfirmDialog` ("Sair sem salvar?", "Sair sem salvar" / "Continuar editando"). Se preferir começar pequeno: só o Diário.

### Financeiro (formulário de despesa e casais/famílias)

**6. Caixa de seleção marcada em lavanda abaixo de 3:1 — Média**

- Onde: `accent-primary` em `src/features/finance/ui/expense-form/participants-fieldset.tsx:125`, `household-shortcut.tsx:49`, `split-mode-fieldset.tsx:34` e `src/features/finance/ui/households/households-section.tsx:359`.
- Regra: `pro-rules.md` "Icon Contrast" (controles e estados ≥ 3:1); WCAG 1.4.11.
- Medido: lavanda `primary` sobre o cartão branco, 2,61:1. O design system já diz que a lavanda clara não identifica nada sozinha.
- Correção: `accent-primary-ink` (5,91:1 no claro; no escuro é o mesmo tom de hoje).

**9. Nomes cortados só aparecem inteiros no `title` — Baixa**

- Onde: `src/features/finance/ui/overview/settlements-section.tsx:90,94`, `suggestions-section.tsx:170,174`; também `src/components/layout/sidebar-trips.tsx:44`.
- Regra: skill `ux` (nada que dependa só de hover). Leitores de tela já recebem a frase inteira; quem usa toque não vê o nome completo.
- Correção: trocar `truncate` por `break-words` (ou `line-clamp-2`) nos nomes das dívidas e pagamentos. Na barra lateral (só no `lg`, com mouse) pode ficar.

### Início logado e Viagens

**7. Texto de 10 px no canhoto do bilhete — Baixa**

- Onde: `src/features/trips/trip-card.tsx:93,97` (`text-[0.625rem]`, "FALTAM" / "DIAS").
- Regra: skill "Text < 12px" (anti-padrão de tipografia).
- Correção: `text-[0.6875rem]` (11px, o mesmo do `.eyebrow`) ou `text-xs`. O `Stamp` (10px) fica: é `aria-hidden` e repete o destino.

### Abas da viagem (cadernos)

**8. Fileira de cadernos rola sem indicar que há mais — Baixa**

- Onde: `src/features/trips/notebook-nav.tsx:43` (barra de rolagem escondida). Em 375px, os seis cadernos não cabem.
- Regra: skill `ux` "Horizontal Scroll" e navegação previsível.
- Correção: esmaecer a borda que tem mais conteúdo (`mask-image` com gradiente, ligado por classe quando `scrollWidth > clientWidth`).

**10. Erro ao carregar a viagem sem `h1` — Baixa**

- Onde: `src/pages/trip-layout.tsx:168` (`TripError`): o título do `ErrorState` é `<p>`.
- Regra: skill `ux` "Heading Hierarchy".
- Correção: `h1` visível "Não conseguimos carregar esta viagem" (como no `TripNotFound`) ou `h1` `sr-only`.

## Telas sem achado próprio

Início deslogado, Visão geral, Roteiro, Lugares, Diário (grade e página da memória), Pessoas e convite, esqueci senha, 404 e erro de rota: só os achados gerais (1, 3, 4) e, nos formulários, 2 e 5.

## Sugestões da skill que não entram (design system prevalece)

- Bordas de campo com 3:1 (`input` tem 1,57:1 no claro): decisão registrada no design system ("bordas e `input` são suaves por decisão de design").
- Barras de progresso com 3:1 (`lagoon` sobre `muted`, 1,83:1): o valor sempre aparece escrito, e `lagoon` é a cor definida para a barra de Lugares.
- `.eyebrow` e rótulos de 11px (`src/index.css`, `invite-preview-card.tsx:32`, `mobile-header.tsx:9`): tamanho do rótulo editorial do design system.
- `scroll-behavior: smooth` global: o app começa cada rota no topo de propósito; rolagem suave só onde já existe.
- Cores por barra no gráfico por categoria: o design system usa uma cor só, com o nome e o ícone da categoria escritos.
