import { useRef, useState } from 'react'

/**
 * Estado de um diálogo de confirmação que executa uma escrita: guarda o alvo, impede envio
 * duplo, mostra a falha dentro do diálogo e só fecha quando a escrita dá certo.
 * `describeFailure` traduz a falha do módulo (Pessoas, Financeiro…) em mensagem pt-BR.
 */
export function useConfirmAction<T, Failure extends { ok: false }>(
  run: (target: T) => Promise<{ ok: true } | Failure>,
  describeFailure: (failure: Failure) => string,
) {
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
      else setError(describeFailure(result))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return { target, pending, error, open, close, confirm }
}
