import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { TripbookClient } from '@/lib/supabase'

import { signJournalPhotoUrls } from './journal-api'
import { JOURNAL_PHOTO_URL_TTL } from './journal-photos'

/** Reassina antes de expirar: a URL vale `JOURNAL_PHOTO_URL_TTL` s (1 h); renova aos ~50 min. */
export const JOURNAL_PHOTO_URL_REFRESH_MS = Math.round(JOURNAL_PHOTO_URL_TTL * 1000 * (5 / 6))
/** De quanto em quanto tempo o hook confere se alguma URL venceu ou precisa de nova tentativa. */
export const JOURNAL_PHOTO_URL_CHECK_MS = 60_000
/** Tentativas seguidas de assinar um caminho que falhou (sem sucesso no meio). */
export const JOURNAL_PHOTO_SIGN_MAX_FAILURES = 3
/** Reassinaturas pedidas por `refresh` (erro de carregamento do `<img>`) por janela. */
export const JOURNAL_PHOTO_REFRESH_MAX = 3
export const JOURNAL_PHOTO_REFRESH_WINDOW_MS = 10 * 60_000

interface Signed {
  url: string | null
  /** Quando foi assinada (`Date.now()`). */
  at: number
}

export interface JournalPhotoUrls {
  /** Só o que já foi resolvido: ausente = carregando; `null` = não foi possível assinar. */
  urls: ReadonlyMap<string, string | null>
  /**
   * Pede uma URL nova para o caminho (use no `onError` do `<img>`: a URL pode ter expirado).
   * Limitado a poucas vezes por janela, para não entrar em loop se o arquivo não existe mais.
   */
  refresh: (path: string) => void
}

/**
 * URLs assinadas das fotos pedidas, em lote.
 * - Cada caminho é assinado uma vez; depois de ~50 min a URL é reassinada (conferência por timer).
 * - Caminho que veio `null` é tentado de novo em intervalos e quando o conjunto de caminhos muda,
 *   até `JOURNAL_PHOTO_SIGN_MAX_FAILURES` falhas seguidas.
 * - `refresh(path)` reassina sob demanda, com limite por janela.
 */
export function useJournalPhotoUrls(
  client: TripbookClient,
  paths: readonly string[],
): JournalPhotoUrls {
  const [signed, setSigned] = useState<ReadonlyMap<string, Signed>>(new Map())
  const store = useRef(new Map<string, Signed>())
  const inFlight = useRef(new Set<string>())
  const failures = useRef(new Map<string, number>())
  const refreshLog = useRef(new Map<string, number[]>())
  const wanted = useRef<string[]>([])
  const mounted = useRef(true)
  // Chave estável: o efeito só roda quando o conjunto de caminhos muda.
  const key = [...new Set(paths)].sort().join('\n')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const sign = useCallback(
    (targets: readonly string[]) => {
      const todo = targets.filter((path) => !inFlight.current.has(path))
      if (todo.length === 0) return
      for (const path of todo) inFlight.current.add(path)
      void signJournalPhotoUrls(client, todo).then((result) => {
        for (const path of todo) inFlight.current.delete(path)
        if (!mounted.current) return
        const now = Date.now()
        for (const path of todo) {
          const url = result.get(path) ?? null
          const previous = store.current.get(path)
          if (url === null) {
            failures.current.set(path, (failures.current.get(path) ?? 0) + 1)
            // Mantém a URL antiga (pode ainda valer); sem ela, registra a indisponibilidade.
            store.current.set(path, previous ?? { url: null, at: now })
          } else {
            failures.current.delete(path)
            store.current.set(path, { url, at: now })
          }
        }
        setSigned(new Map(store.current))
      })
    },
    [client],
  )

  const ensure = useCallback(() => {
    const now = Date.now()
    const due = wanted.current.filter((path) => {
      if ((failures.current.get(path) ?? 0) >= JOURNAL_PHOTO_SIGN_MAX_FAILURES) return false
      const entry = store.current.get(path)
      return !entry || entry.url === null || now - entry.at >= JOURNAL_PHOTO_URL_REFRESH_MS
    })
    sign(due)
  }, [sign])

  useEffect(() => {
    wanted.current = key === '' ? [] : key.split('\n')
    // Conjunto novo (ou cliente novo): quem estava indisponível ganha novas tentativas.
    for (const path of wanted.current) {
      if (store.current.get(path)?.url === null) failures.current.delete(path)
    }
    ensure()
    const timer = setInterval(ensure, JOURNAL_PHOTO_URL_CHECK_MS)
    return () => {
      clearInterval(timer)
    }
  }, [key, ensure])

  const refresh = useCallback(
    (path: string) => {
      const now = Date.now()
      const recent = (refreshLog.current.get(path) ?? []).filter(
        (at) => now - at < JOURNAL_PHOTO_REFRESH_WINDOW_MS,
      )
      if (recent.length >= JOURNAL_PHOTO_REFRESH_MAX) {
        refreshLog.current.set(path, recent)
        return
      }
      refreshLog.current.set(path, [...recent, now])
      sign([path])
    },
    [sign],
  )

  const urls = useMemo(
    () => new Map([...signed].map(([path, value]) => [path, value.url] as const)),
    [signed],
  )
  return { urls, refresh }
}
