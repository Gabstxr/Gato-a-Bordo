import { useEffect, useState } from 'react'

/** Quanto tempo um aviso de sucesso fica na tela. */
export const NOTICE_DURATION_MS = 6000

export type TransientNotice = { id: number; text: string }

/**
 * Aviso de sucesso que some sozinho. `id` muda a cada `announce`: quem exibe usa `key={id}`
 * para o leitor de tela anunciar de novo, mesmo com o texto repetido.
 */
export function useTransientNotice() {
  const [notice, setNotice] = useState<TransientNotice | null>(null)

  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(() => {
      setNotice(null)
    }, NOTICE_DURATION_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [notice])

  return {
    notice,
    announce: (text: string) => {
      setNotice((current) => ({ id: (current?.id ?? 0) + 1, text }))
    },
    clear: () => {
      setNotice(null)
    },
  }
}
