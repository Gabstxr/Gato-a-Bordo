import { ImageOff } from 'lucide-react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Fotos coladas na folha; as demais ficam na página da memória ("+N"). */
export const JOURNAL_COLLAGE_MAX = 3

type JournalCollageProps = {
  /** Todas as fotos da memória, na ordem salva. Só as primeiras `JOURNAL_COLLAGE_MAX` aparecem. */
  paths: readonly string[]
  /** Ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  className?: string
}

/**
 * Colagem de polaroides na folha do Diário: 1 foto grande com fita; 2 sobrepostas e inclinadas
 * para lados opostos; 3 ou mais num mosaico (uma grande e duas pequenas), com "+N fotos" na
 * última. Só enfeite visual: a inclinação é fixa (nada se mexe) e a fita é `aria-hidden`.
 * A quantidade de fotos é dita em texto pela memória, não aqui.
 */
export function JournalCollage({ paths, urls, onPhotoError, className }: JournalCollageProps) {
  const shown = paths.slice(0, JOURNAL_COLLAGE_MAX)
  const extra = paths.length - shown.length
  const [first, second, third] = shown
  if (first === undefined) return null

  if (second === undefined) {
    return (
      <div className={cn('relative pt-3', className)}>
        <Tape />
        <Polaroid
          path={first}
          urls={urls}
          onPhotoError={onPhotoError}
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
          path={first}
          urls={urls}
          onPhotoError={onPhotoError}
          ratio="aspect-square"
          className="relative z-10 -rotate-3"
        />
        <Polaroid
          path={second}
          urls={urls}
          onPhotoError={onPhotoError}
          ratio="aspect-square"
          className="mt-8 -ml-4 rotate-2"
        />
      </div>
    )
  }

  return (
    <div className={cn('relative grid grid-cols-[2fr_1fr] gap-2 pt-3', className)}>
      <Tape />
      <Polaroid
        path={first}
        urls={urls}
        onPhotoError={onPhotoError}
        ratio="aspect-[3/4]"
        className="row-span-2 -rotate-[1.5deg]"
      />
      <Polaroid
        path={second}
        urls={urls}
        onPhotoError={onPhotoError}
        ratio="aspect-square"
        className="rotate-2"
      />
      <div className="relative">
        <Polaroid
          path={third}
          urls={urls}
          onPhotoError={onPhotoError}
          ratio="aspect-square"
          className="-rotate-2"
        />
        {extra > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-1 bottom-1 rounded-full bg-scrim/80 px-2 py-0.5 font-mono text-xs text-scrim-foreground"
          >
            +{extra}
          </span>
        ) : null}
      </div>
    </div>
  )
}

/** Pedaço de fita sobre a primeira foto (o único enfeite da memória). */
function Tape() {
  return (
    <span aria-hidden="true" className="absolute top-0 left-6 z-20 h-5 w-16 -rotate-6 bg-tape" />
  )
}

type PolaroidProps = {
  path: string
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  ratio: string
  className?: string
}

function Polaroid({ path, urls, onPhotoError, ratio, className }: PolaroidProps) {
  const url = urls.get(path)
  return (
    <div className={cn('shadow-paper rounded-xs bg-frame p-1.5 pb-3', className)}>
      <div className={cn('relative overflow-hidden bg-muted', ratio)}>
        {url === undefined ? (
          <Skeleton className="size-full rounded-none" />
        ) : url === null ? (
          <div className="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-xs text-muted-foreground">
            <ImageOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
            Foto indisponível
          </div>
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
      </div>
    </div>
  )
}
