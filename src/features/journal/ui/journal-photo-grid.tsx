import { ImageOff } from 'lucide-react'
import { useState } from 'react'

import { PhotoFrame } from '@/components/photo-frame'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { JournalPhotoDialog, type DialogPhoto } from './journal-photo-dialog'

type JournalPhotoGridProps = {
  paths: readonly string[]
  /** Resolvidas: ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  /** Como a memória é chamada no texto alternativo. */
  entryLabel: string
  /** Uma imagem não carregou (a URL assinada pode ter expirado): peça uma nova. */
  onPhotoError: (path: string) => void
}

/**
 * Todas as fotos da memória (na página dela): uma foto sozinha ganha moldura; várias ficam numa
 * grade de miniaturas quadradas. Cada miniatura abre a foto grande, com a galeria inteira.
 */
export function JournalPhotoGrid({ paths, urls, entryLabel, onPhotoError }: JournalPhotoGridProps) {
  const [openPath, setOpenPath] = useState<string | null>(null)
  if (paths.length === 0) return null

  const available: DialogPhoto[] = paths.flatMap((path) => {
    const url = urls.get(path)
    return url ? [{ path, url }] : []
  })
  const openIndex = openPath === null ? -1 : available.findIndex((photo) => photo.path === openPath)
  const single = paths.length === 1
  const total = paths.length
  const ratioClass = single ? 'aspect-[4/3]' : 'aspect-square'

  const tiles = paths.map((path, position) => {
    const url = urls.get(path)
    const alt = `Foto ${String(position + 1)} de ${String(total)} da memória ${entryLabel}`
    const tile =
      url === undefined ? (
        <Skeleton className={cn('w-full', ratioClass)} />
      ) : url === null ? (
        <div
          className={cn(
            'flex w-full flex-col items-center justify-center gap-1 rounded-xs border border-dashed border-input bg-card/60 p-3 text-center text-xs text-muted-foreground',
            ratioClass,
          )}
        >
          <ImageOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
          Foto indisponível
          <span className="sr-only">: {alt}</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setOpenPath(path)
          }}
          className="relative block w-full overflow-hidden rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <img
            src={url}
            alt={alt}
            loading="lazy"
            decoding="async"
            onError={() => {
              onPhotoError(path)
            }}
            className={cn('w-full object-cover transition-opacity hover:opacity-90', ratioClass)}
          />
        </button>
      )
    return <li key={path}>{single ? <PhotoFrame>{tile}</PhotoFrame> : tile}</li>
  })

  return (
    <>
      <ul
        aria-label={`Fotos da memória ${entryLabel}`}
        className={cn('mt-8', single ? 'max-w-xl' : 'grid grid-cols-2 gap-3 sm:grid-cols-3')}
      >
        {tiles}
      </ul>

      {openIndex >= 0 ? (
        <JournalPhotoDialog
          photos={available}
          index={openIndex}
          entryLabel={entryLabel}
          onPhotoError={onPhotoError}
          onIndexChange={(next) => {
            setOpenPath(available[next]?.path ?? null)
          }}
          onClose={() => {
            setOpenPath(null)
          }}
        />
      ) : null}
    </>
  )
}
