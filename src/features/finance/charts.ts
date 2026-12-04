import { EXPENSE_CATEGORY_LABELS } from './data/category-labels'
import type { ExpenseCategory } from './data/finance-api'
import type { PersonBalance, UserId } from './types'
import { largestRemainder } from './split'

/**
 * Agregações dos gráficos do Financeiro. Lógica pura, em centavos inteiros, sobre dados que a
 * tela já carregou (despesas com partes GRAVADAS). Nada é redividido aqui.
 */

/** O mínimo de uma despesa que os gráficos precisam. */
export interface ChartExpense {
  readonly category: ExpenseCategory
  /** YYYY-MM-DD, sem fuso. */
  readonly spentOn: string
  readonly amountCents: number
  readonly shares: readonly { readonly userId: UserId; readonly amountCents: number }[]
}

// ---------------------------------------------------------------------------------------------
// Por categoria
// ---------------------------------------------------------------------------------------------

export type CategoryMetric = 'group' | 'mine'

export interface CategoryRow {
  readonly category: ExpenseCategory
  readonly label: string
  /** Total do grupo ou a parte do usuário, conforme a métrica pedida. */
  readonly cents: number
  /** Percentual inteiro; a soma das linhas é sempre 100 (maiores restos). */
  readonly percent: number
  /** Participação positiva mas menor que 1%: a tela mostra "<1%". */
  readonly belowOnePercent: boolean
}

/**
 * Categorias com valor positivo, da maior para a menor (empate: ordem do nome). Em `group` soma o
 * valor das despesas; em `mine`, as partes do usuário.
 */
export function categoryBreakdown(
  expenses: readonly ChartExpense[],
  userId: UserId,
  metric: CategoryMetric,
): CategoryRow[] {
  const totals = new Map<ExpenseCategory, number>()
  for (const expense of expenses) {
    const value =
      metric === 'group'
        ? expense.amountCents
        : expense.shares.reduce(
            (sum, share) => (share.userId === userId ? sum + share.amountCents : sum),
            0,
          )
    totals.set(expense.category, (totals.get(expense.category) ?? 0) + value)
  }
  const entries = [...totals.entries()]
    .filter(([, cents]) => cents > 0)
    .sort(
      ([catA, a], [catB, b]) =>
        b - a ||
        EXPENSE_CATEGORY_LABELS[catA].localeCompare(EXPENSE_CATEGORY_LABELS[catB], 'pt-BR'),
    )
  const total = entries.reduce((sum, [, cents]) => sum + cents, 0)
  const percents = largestRemainderPercents(entries.map(([, cents]) => cents))
  return entries.map(([category, cents], index) => ({
    category,
    label: EXPENSE_CATEGORY_LABELS[category],
    cents,
    percent: percents[index] ?? 0,
    belowOnePercent: cents > 0 && cents * 100 < total,
  }))
}

/** Percentuais inteiros que somam exatamente 100, pelo mesmo método do maior resto do motor. */
export function largestRemainderPercents(values: readonly number[]): number[] {
  if (values.every((value) => value <= 0)) return values.map(() => 0)
  return largestRemainder(
    100,
    values.map((weight) => ({ userId: '', weight: Math.max(0, weight) })),
  ).map((item) => item.amountCents)
}

// ---------------------------------------------------------------------------------------------
// Por pessoa
// ---------------------------------------------------------------------------------------------

export interface PersonFlow {
  readonly userId: UserId
  /** Quanto a pessoa pagou nas despesas (conta conjunta já dividida pelo motor). */
  readonly paidCents: number
  /** Soma das partes devidas, mais a parte de pessoas fora do app que a pessoa pagou. */
  readonly consumedCents: number
  /** pago − consumido: positivo = tem a receber das despesas, negativo = deve. Sem acertos. */
  readonly diffCents: number
}

/**
 * Pago × consumido por pessoa, a partir dos saldos do motor (`paidCents`, `owedCents` e
 * `outsideCents`), que não dependem dos acertos. A parte de pessoas fora do app conta como
 * consumo de quem pagou por elas, para que a diferença bata com o saldo das despesas. Quem não
 * pagou nem consumiu nada fica de fora; maior pagador primeiro.
 */
export function personFlows(balances: readonly PersonBalance[]): PersonFlow[] {
  return balances
    .filter((balance) => balance.paidCents > 0 || balance.owedCents > 0)
    .map((balance) => {
      const consumedCents = balance.owedCents + balance.outsideCents
      return {
        userId: balance.userId,
        paidCents: balance.paidCents,
        consumedCents,
        diffCents: balance.paidCents - consumedCents,
      }
    })
    .sort((a, b) => b.paidCents - a.paidCents || a.userId.localeCompare(b.userId))
}
