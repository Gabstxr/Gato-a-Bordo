import type { FinanceFailure } from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import { useConfirmAction } from '@/hooks/use-confirm-action'

function describe(failure: FinanceFailure): string {
  return financeErrorMessage(failure.reason, failure.code)
}

/** Confirmação de escrita do Financeiro: o hook compartilhado com as mensagens do módulo. */
export function useFinanceConfirm<T>(run: (target: T) => Promise<{ ok: true } | FinanceFailure>) {
  return useConfirmAction<T, FinanceFailure>(run, describe)
}
