import { useEffect, useRef, useState } from 'react'

import { MAX_JOURNAL_PHOTOS, validateJournalPhoto } from '@/features/journal/data/journal-photos'

/** Foto escolhida e ainda não enviada, com a URL temporária da prévia. */
export interface PickedPhoto {
  key: string
  file: File
  url: string
}

/**
 * Fotos novas de uma entrada: valida tipo e tamanho, respeita o limite de 6 (contando as fotos
 * que a entrada já tem), cria as prévias e as libera ao remover ou ao desmontar.
 * `existingCount` = fotos já salvas que continuam na entrada.
 */
export function useJournalPhotoSelection(existingCount: number) {
  const [picked, setPicked] = useState<PickedPhoto[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const latest = useRef(picked)

  useEffect(() => {
    latest.current = picked
  }, [picked])

  // Ao desmontar, libera as URLs temporárias que ainda existem.
  useEffect(
    () => () => {
      for (const photo of latest.current) URL.revokeObjectURL(photo.url)
    },
    [],
  )

  const slots = Math.max(0, MAX_JOURNAL_PHOTOS - existingCount - picked.length)

  function add(files: readonly File[]) {
    if (files.length === 0) return
    const accepted: PickedPhoto[] = []
    const problems: string[] = []
    let overflow = 0
    for (const file of files) {
      const message = validateJournalPhoto(file)
      if (message) {
        problems.push(`${file.name || 'Arquivo'}: ${message}`)
      } else if (accepted.length >= slots) {
        overflow += 1
      } else {
        accepted.push({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file) })
      }
    }
    if (overflow > 0) {
      problems.push(
        `Cada entrada tem até ${String(MAX_JOURNAL_PHOTOS)} fotos. ${
          overflow === 1 ? '1 foto ficou de fora' : `${String(overflow)} fotos ficaram de fora`
        }; remova alguma para trocar.`,
      )
    }
    setError(problems.length > 0 ? problems.join(' ') : null)
    if (accepted.length > 0) {
      setPicked((current) => [...current, ...accepted])
      setNotice(
        accepted.length === 1
          ? '1 foto adicionada.'
          : `${String(accepted.length)} fotos adicionadas.`,
      )
    } else {
      setNotice('')
    }
  }

  function remove(key: string) {
    const target = picked.find((photo) => photo.key === key)
    if (!target) return
    URL.revokeObjectURL(target.url)
    setPicked((current) => current.filter((photo) => photo.key !== key))
    setError(null)
    setNotice('Foto removida.')
  }

  /** Aviso para quem usa leitor de tela, depois de remover uma foto já salva. */
  function announceRemoval() {
    setError(null)
    setNotice('Foto removida.')
  }

  return { picked, slots, error, notice, add, remove, announceRemoval }
}
