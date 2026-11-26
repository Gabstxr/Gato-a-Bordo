import { useCallback, useEffect, useState } from 'react'

import { reportError } from '@/lib/report-error'

export type AsyncResource<T> = (
  | { status: 'loading'; data: undefined }
  | { status: 'error'; data: undefined; error: unknown }
  | { status: 'ready'; data: T }
) & {
  /** Refaz a busca do escopo atual. */
  retry: () => void
}

type Settled<T> =
  | { scope: string; request: string; status: 'ready'; data: T }
  | { scope: string; request: string; status: 'error'; error: unknown }

export interface AsyncResourceOptions {
  /** Rótulo para `reportError` (sem dados pessoais). */
  errorContext: string
  /** Fonte de eventos de "dados mudaram": recebe o recarregador, devolve o cancelamento. */
  subscribe?: (refetch: () => void) => () => void
}

/**
 * Busca assíncrona simples, sem biblioteca de cache.
 * - `scope` identifica o que é buscado (ex.: usuário + id); `null` = não buscar.
 * - `load` deve ser estável (useCallback) e mudar junto com o escopo.
 * - Respostas obsoletas (escopo trocado, recarga mais nova, desmontagem) são descartadas.
 * - Numa recarga do mesmo escopo, os dados atuais continuam na tela até a nova resposta.
 */
export function useAsyncResource<T>(
  scope: string | null,
  load: () => Promise<T>,
  { errorContext, subscribe }: AsyncResourceOptions,
): AsyncResource<T> {
  const [generation, setGeneration] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const request = scope === null ? null : `${scope}#${String(generation)}`

  const retry = useCallback(() => {
    setGeneration((value) => value + 1)
  }, [])

  useEffect(() => (subscribe ? subscribe(retry) : undefined), [subscribe, retry])

  useEffect(() => {
    if (scope === null || request === null) return
    let current = true
    load().then(
      (data) => {
        if (current) setSettled({ scope, request, status: 'ready', data })
      },
      (error: unknown) => {
        reportError(error, errorContext)
        if (current) setSettled({ scope, request, status: 'error', error })
      },
    )
    return () => {
      current = false
    }
  }, [scope, request, load, errorContext])

  if (!settled || scope === null || settled.scope !== scope) {
    return { status: 'loading', data: undefined, retry }
  }
  if (settled.request !== request) {
    // Recarga em andamento: mantém os dados já exibidos; depois de um erro, volta a "carregando".
    return settled.status === 'ready'
      ? { status: 'ready', data: settled.data, retry }
      : { status: 'loading', data: undefined, retry }
  }
  return settled.status === 'ready'
    ? { status: 'ready', data: settled.data, retry }
    : { status: 'error', data: undefined, error: settled.error, retry }
}
