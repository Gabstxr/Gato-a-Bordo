/** Uso do orçamento: percentual inteiro (para baixo) e se o gasto passou dele, decidido em centavos. */
export interface BudgetUsage {
  percent: number
  over: boolean
}

/** `null` sem orçamento positivo. Vale para o Financeiro e a Visão geral. */
export function budgetUsage(
  totalSpentCents: number,
  budgetCents: number | null,
): BudgetUsage | null {
  if (budgetCents === null || budgetCents <= 0) return null
  return {
    percent: Math.floor((totalSpentCents / budgetCents) * 100),
    over: totalSpentCents > budgetCents,
  }
}
