import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'

import { Button } from '@/components/ui/button'

export interface DialogPhoto {
  path: string
  url: string
}

type JournalPhotoDialogProps = {
  photos: readonly DialogPhoto[]
  /** Posição (a partir de 0) da foto aberta. */
  index: number
  /** Como a entrada é chamada no texto alternativo: título ou "de <autor>". */
  entryLabel: string
  onIndexChange: (index: number) => void
  /** A foto grande não carregou (URL possivelmente expirada). */
  onPhotoError: (path: string) => void
  onClose: () => void
}

/**
 * Foto grande num `<dialog>` modal: Esc fecha, setas trocam de foto, o foco fica preso e volta
 * ao elemento que abriu (a miniatura). Monte só enquanto estiver aberto.
 */
export function JournalPhotoDialog({
  photos,
  index,
  entryLabel,
  onIndexChange,
  onPhotoError,
  onClose,
}: JournalPhotoDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const photo = photos[index]

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    closeRef.current?.focus()
    return () => {
      if (dialog.open) dialog.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  if (!photo) return null
  const total = photos.length

  function go(step: number) {
    onIndexChange((index + step + total) % total)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (total < 2) return
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      go(-1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      go(1)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Esc: quem decide é o pai (estado).
        event.preventDefault()
        onClose()
      }}
      onKeyDown={handleKeyDown}
      onClick={(event) => {
        // Clique no fundo escurecido (o próprio <dialog>), não no conteúdo.
        if (event.target === event.currentTarget) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] max-w-4xl rounded-lg border border-border bg-card p-3 text-card-foreground shadow-lg outline-none backdrop:bg-foreground/70 sm:p-4"
    >
      <div className="flex items-center justify-between gap-3 pb-3">
        <p id={titleId} className="text-sm text-muted-foreground">
          Foto {index + 1} de {total}
          <span className="sr-only"> da entrada {entryLabel}</span>
        </p>
        <Button ref={closeRef} type="button" variant="ghost" size="icon" onClick={onClose}>
          <X aria-hidden="true" />
          <span className="sr-only">Fechar foto</span>
        </Button>
      </div>

      <img
        src={photo.url}
        onError={() => {
          onPhotoError(photo.path)
        }}
        alt={`Foto ${String(index + 1)} de ${String(total)} da entrada ${entryLabel}`}
        className="mx-auto max-h-[calc(100dvh-10rem)] w-auto max-w-full rounded-md object-contain"
      />

      {total > 1 ? (
        <div className="flex items-center justify-between gap-3 pt-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              go(-1)
            }}
          >
            <ChevronLeft aria-hidden="true" />
            Foto anterior
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              go(1)
            }}
          >
            Próxima foto
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </dialog>
  )
}
