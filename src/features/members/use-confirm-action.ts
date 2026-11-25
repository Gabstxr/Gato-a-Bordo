import { useRef, useState } from 'react'

import { failureMessage } from './action-messages'
import type { ActionResult } from './members-api'

/**
 * Estado de um diálogo de confirmação que executa uma escrita: guarda o alvo, impede envio
 * duplo, mostra a falha dentro do diálogo e só fecha quando a escrita dá certo.
 */
export function useConfirmAction<T>(run: (target: T) => Promise<ActionResult>) {
  const [target, setTarget] = useState<T | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  function open(next: T) {
    setError(null)
    setTarget(next)
  }

  function close() {
    if (inFlight.current) return
    setTarget(null)
    setError(null)
  }

  async function confirm() {
    if (target === null || inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError(null)
    try {
      const result = await run(target)
      if (result.ok) setTarget(null)
      else setError(failureMessage(result.reason, result.code))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return { target, pending, error, open, close, confirm }
}
