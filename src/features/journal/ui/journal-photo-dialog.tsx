import { ChevronLeft, ChevronRight, ImageOff, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export interface DialogPhoto {
  path: string
  /** Ausente = ainda assinando; `null` = indisponível. */
  url: string | null | undefined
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

/** Arraste mínimo (px) para o gesto de deslizar trocar de foto. */
const SWIPE_PX = 50

type Direction = 'next' | 'prev' | null

const ROUND_BUTTON =
  'flex size-11 items-center justify-center rounded-full bg-card/90 text-foreground shadow-lg backdrop-blur-sm transition-transform duration-200 hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-scrim-foreground'

/**
 * Carrossel das fotos de uma memória, num `<dialog>` modal escuro: a foto entra deslizando do
 * lado para onde se andou; setas na tela, setas do teclado, deslizar o dedo e as miniaturas
 * trocam de foto. Esc ou clique no fundo fecham; o foco fica preso e volta a quem abriu.
 * Monte só enquanto estiver aberto.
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
  const swipeStart = useRef<number | null>(null)
  const [direction, setDirection] = useState<Direction>(null)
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

  function show(next: number) {
    if (next === index) return
    setDirection(next > index ? 'next' : 'prev')
    onIndexChange(next)
  }

  function go(step: number) {
    setDirection(step > 0 ? 'next' : 'prev')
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

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current
    swipeStart.current = null
    if (start === null || total < 2) return
    const delta = event.clientX - start
    if (Math.abs(delta) >= SWIPE_PX) go(delta < 0 ? 1 : -1)
  }

  const alt = `Foto ${String(index + 1)} de ${String(total)} da memória ${entryLabel}`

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
      className="m-auto max-h-dvh w-full max-w-5xl bg-transparent p-3 text-scrim-foreground outline-none backdrop:bg-scrim/90 backdrop:backdrop-blur-sm sm:p-6"
    >
      <div className="flex items-center justify-between gap-3 pb-3">
        <p id={titleId} className="font-mono text-sm tabular-nums">
          <span aria-hidden="true">
            {index + 1} / {total}
          </span>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            Foto {index + 1} de {total} da memória {entryLabel}
          </span>
        </p>
        <button ref={closeRef} type="button" onClick={onClose} className={ROUND_BUTTON}>
          <X aria-hidden="true" className="size-5" />
          <span className="sr-only">Fechar foto</span>
        </button>
      </div>

      <div
        data-swipe-area=""
        className="relative flex h-[min(72dvh,44rem)] touch-pan-y items-center justify-center overflow-hidden select-none"
        onPointerDown={(event) => {
          swipeStart.current = event.clientX
        }}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStart.current = null
        }}
      >
        <div
          // A chave troca a cada foto: o quadro novo entra animado do lado certo.
          key={photo.path}
          className={cn(
            'flex size-full items-center justify-center',
            direction === 'next'
              ? 'animate-slide-from-right'
              : direction === 'prev'
                ? 'animate-slide-from-left'
                : 'animate-pop-in',
          )}
        >
          {photo.url === undefined ? (
            <Skeleton className="aspect-[4/3] w-full max-w-2xl rounded-md bg-scrim-foreground/10" />
          ) : photo.url === null ? (
            <div className="flex flex-col items-center gap-2 text-sm">
              <ImageOff aria-hidden="true" className="size-8" strokeWidth={1.5} />
              Foto indisponível
              <span className="sr-only">: {alt}</span>
            </div>
          ) : (
            <img
              src={photo.url}
              alt={alt}
              draggable={false}
              onError={() => {
                onPhotoError(photo.path)
              }}
              className="max-h-full max-w-full rounded-md object-contain shadow-2xl"
            />
          )}
        </div>

        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={() => {
                go(-1)
              }}
              className={cn(ROUND_BUTTON, 'absolute top-1/2 left-1 -translate-y-1/2 sm:left-3')}
            >
              <ChevronLeft aria-hidden="true" className="size-6" />
              <span className="sr-only">Foto anterior</span>
            </button>
            <button
              type="button"
              onClick={() => {
                go(1)
              }}
              className={cn(ROUND_BUTTON, 'absolute top-1/2 right-1 -translate-y-1/2 sm:right-3')}
            >
              <ChevronRight aria-hidden="true" className="size-6" />
              <span className="sr-only">Próxima foto</span>
            </button>
          </>
        ) : null}
      </div>

      {total > 1 ? (
        <ul
          aria-label="Escolher foto"
          className="mx-auto mt-4 flex max-w-full [scrollbar-width:none] justify-center-safe gap-2 overflow-x-auto p-2"
        >
          {photos.map((item, position) => {
            const current = position === index
            return (
              <li key={item.path} className="shrink-0">
                <button
                  type="button"
                  aria-current={current ? 'true' : undefined}
                  onClick={() => {
                    show(position)
                  }}
                  className={cn(
                    'block size-12 overflow-hidden rounded-md bg-scrim-foreground/10 transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-scrim-foreground sm:size-14',
                    current
                      ? 'scale-110 opacity-100 ring-2 ring-scrim-foreground'
                      : 'opacity-50 hover:scale-105 hover:opacity-90',
                  )}
                >
                  {item.url ? (
                    <img
                      src={item.url}
                      alt=""
                      loading="lazy"
                      draggable={false}
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center">
                      {item.url === null ? (
                        <ImageOff aria-hidden="true" className="size-4" strokeWidth={1.5} />
                      ) : (
                        <span className="size-full animate-pulse bg-scrim-foreground/10" />
                      )}
                    </span>
                  )}
                  <span className="sr-only">Ver foto {position + 1}</span>
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
    </dialog>
  )
}
