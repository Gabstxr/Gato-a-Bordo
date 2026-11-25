import { useRef, useState } from 'react'

import type { FinanceFailure } from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'

type Result = { ok: true } | FinanceFailure

/** Escrita avulsa (sem diálogo): impede envio duplo e guarda a mensagem de falha. */
export function useFinanceMutation(onSuccess: () => void) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  async function run(write: () => Promise<Result>): Promise<boolean> {
    if (inFlight.current) return false
    inFlight.current = true
    setPending(true)
    setError(null)
    try {
      const result = await write()
      if (result.ok) {
        onSuccess()
        return true
      }
      setError(financeErrorMessage(result.reason, result.code))
      return false
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return { pending, error, run, clearError: () => setError(null) }
}
