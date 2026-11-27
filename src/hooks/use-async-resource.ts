import { useCallback, useEffect, useRef, useState } from 'react'

import { reportError } from '@/lib/report-error'
import { isAuthFailure } from '@/lib/request-failure'

/** Falhas silenciosas seguidas toleradas antes de mostrar o erro. */
export const MAX_SILENT_FAILURES = 3

/** Informado a `load`: numa recarga silenciosa, recusar dados duvidosos (lançar) mantém a tela. */
export interface LoadContext {
  silent: boolean
}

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
  /**
   * Fonte de eventos de "dados mudaram": recebe o recarregador e o recarregador silencioso, e
   * devolve o cancelamento. O silencioso mantém na tela os dados atuais se a busca falhar (um
   * erro de rede num refresh em segundo plano não pode trocar um formulário aberto por um erro).
   */
  subscribe?: (refetch: () => void, refetchSilently: () => void) => () => void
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
  load: (context: LoadContext) => Promise<T>,
  { errorContext, subscribe }: AsyncResourceOptions,
): AsyncResource<T> {
  const [generation, setGeneration] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const request = scope === null ? null : `${scope}#${String(generation)}`
  // A última recarga foi silenciosa? Lido no início do efeito de busca, antes de qualquer outra.
  const silentRef = useRef(false)
  // Último estado assentado: uma falha silenciosa só mantém os dados se ele for `ready` do escopo.
  const settledRef = useRef<Settled<T> | null>(null)
  // Falhas silenciosas seguidas: depois de MAX_SILENT_FAILURES, o erro é mostrado.
  const silentFailuresRef = useRef(0)

  const retry = useCallback(() => {
    silentRef.current = false
    setGeneration((value) => value + 1)
  }, [])
  const retrySilently = useCallback(() => {
    silentRef.current = true
    setGeneration((value) => value + 1)
  }, [])

  useEffect(
    () => (subscribe ? subscribe(retry, retrySilently) : undefined),
    [subscribe, retry, retrySilently],
  )

  useEffect(() => {
    if (scope === null || request === null) return
    let current = true
    const silent = silentRef.current
    load({ silent }).then(
      (data) => {
        if (!current) return
        silentFailuresRef.current = 0
        const next: Settled<T> = { scope, request, status: 'ready', data }
        settledRef.current = next
        setSettled(next)
      },
      (error: unknown) => {
        reportError(error, errorContext)
        if (!current) return
        // Falha de uma recarga em segundo plano: os dados já exibidos continuam valendo, desde
        // que estejam prontos neste escopo, a falha não seja de autenticação e não se repita.
        const shown = settledRef.current
        if (
          silent &&
          shown?.status === 'ready' &&
          shown.scope === scope &&
          !isAuthFailure(error) &&
          silentFailuresRef.current + 1 < MAX_SILENT_FAILURES
        ) {
          silentFailuresRef.current += 1
          return
        }
        silentFailuresRef.current = 0
        const next: Settled<T> = { scope, request, status: 'error', error }
        settledRef.current = next
        setSettled(next)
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
