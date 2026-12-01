import { ImageOff } from 'lucide-react'

import { cn } from '@/lib/utils'

/** Fotos coladas na folha; as demais aparecem no carrossel ("+N"). */
export const JOURNAL_COLLAGE_MAX = 3

type JournalCollageProps = {
  /** Todas as fotos da memória, na ordem salva. Só as primeiras `JOURNAL_COLLAGE_MAX` aparecem. */
  paths: readonly string[]
  /** Ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  /** Abre o carrossel na foto clicada (posição a partir de 0). */
  onOpen: (index: number) => void
  /** Como a memória é chamada no rótulo dos botões. */
  entryLabel: string
  className?: string
}

/**
 * Colagem de polaroides na folha do Diário: 1 foto grande com fita; 2 sobrepostas e inclinadas
 * para lados opostos; 3 ou mais num mosaico (uma grande e duas pequenas), com "+N" na última.
 * As fotos "caem" na folha ao aparecer, endireitam e sobem ao passar o ponteiro, e cada uma é um
 * botão que abre o carrossel nela. A fita é `aria-hidden`.
 */
export function JournalCollage({
  paths,
  urls,
  onPhotoError,
  onOpen,
  entryLabel,
  className,
}: JournalCollageProps) {
  const shown = paths.slice(0, JOURNAL_COLLAGE_MAX)
  const extra = paths.length - shown.length
  const [first, second, third] = shown
  if (first === undefined) return null
  const total = paths.length
  const common = { urls, onPhotoError, onOpen, entryLabel, total }

  if (second === undefined) {
    return (
      <div className={cn('relative pt-3', className)}>
        <Tape />
        <Polaroid
          {...common}
          path={first}
          position={0}
          ratio="aspect-[4/3]"
          className="-rotate-[1.5deg]"
        />
      </div>
    )
  }

  if (third === undefined) {
    return (
      <div className={cn('relative grid grid-cols-[1fr_1fr] pt-3', className)}>
        <Tape />
        <Polaroid
          {...common}
          path={first}
          position={0}
          ratio="aspect-square"
          className="relative z-10 -rotate-3"
        />
        <Polaroid
          {...common}
          path={second}
          position={1}
          ratio="aspect-square"
          className="mt-8 -ml-4 rotate-2 [animation-delay:120ms]"
        />
      </div>
    )
  }

  return (
    <div className={cn('relative grid grid-cols-[2fr_1fr] gap-2 pt-3', className)}>
      <Tape />
      <Polaroid
        {...common}
        path={first}
        position={0}
        ratio="aspect-[3/4]"
        className="row-span-2 -rotate-[1.5deg]"
      />
      <Polaroid
        {...common}
        path={second}
        position={1}
        ratio="aspect-square"
        className="rotate-2 [animation-delay:120ms]"
      />
      <Polaroid
        {...common}
        path={third}
        position={2}
        extra={extra}
        ratio="aspect-square"
        className="-rotate-2 [animation-delay:240ms]"
      />
    </div>
  )
}

/** Pedaço de fita sobre a primeira foto (o único enfeite da memória). */
function Tape() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-6 z-20 h-5 w-16 -rotate-6 animate-fade-in bg-tape [animation-delay:300ms]"
    />
  )
}

type PolaroidProps = {
  path: string
  position: number
  total: number
  /** Fotos que não couberam na colagem ("+N" sobre esta). */
  extra?: number
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  onOpen: (index: number) => void
  entryLabel: string
  ratio: string
  className?: string
}

function Polaroid({
  path,
  position,
  total,
  extra = 0,
  urls,
  onPhotoError,
  onOpen,
  entryLabel,
  ratio,
  className,
}: PolaroidProps) {
  const url = urls.get(path)
  const more = extra > 0 ? `, e mais ${String(extra)}` : ''
  return (
    <button
      type="button"
      onClick={() => {
        onOpen(position)
      }}
      className={cn(
        'shadow-paper relative block w-full animate-drop-in cursor-zoom-in rounded-xs bg-frame p-1.5 pb-3 text-left transition-[rotate,translate,scale,box-shadow] duration-300 ease-spring hover:z-30 hover:-translate-y-1 hover:scale-[1.04] hover:rotate-0 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
    >
      <span className="sr-only">
        Ver foto {position + 1} de {total} da memória {entryLabel}
        {more}
      </span>
      <span className={cn('relative block overflow-hidden bg-muted', ratio)}>
        {url === undefined ? (
          <span className="block size-full animate-pulse bg-muted" />
        ) : url === null ? (
          <span className="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-xs text-muted-foreground">
            <ImageOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
            Foto indisponível
          </span>
        ) : (
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => {
              onPhotoError(path)
            }}
            className="size-full object-cover"
          />
        )}
        {extra > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-1 bottom-1 rounded-full bg-scrim/80 px-2 py-0.5 font-mono text-xs text-scrim-foreground"
          >
            +{extra}
          </span>
        ) : null}
      </span>
    </button>
  )
}
