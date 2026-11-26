import { ImageOff } from 'lucide-react'
import { useState } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { JournalPhotoDialog, type DialogPhoto } from './journal-photo-dialog'

type JournalPhotoGridProps = {
  paths: readonly string[]
  /** Resolvidas: ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  /** Como a entrada é chamada no texto alternativo. */
  entryLabel: string
  /** Uma imagem não carregou (a URL assinada pode ter expirado): peça uma nova. */
  onPhotoError: (path: string) => void
}

/** Fotos da entrada em grade editorial: miniaturas que abrem a foto grande. */
export function JournalPhotoGrid({ paths, urls, entryLabel, onPhotoError }: JournalPhotoGridProps) {
  const [openPath, setOpenPath] = useState<string | null>(null)
  if (paths.length === 0) return null

  const available: DialogPhoto[] = paths.flatMap((path) => {
    const url = urls.get(path)
    return url ? [{ path, url }] : []
  })
  const openIndex = openPath === null ? -1 : available.findIndex((photo) => photo.path === openPath)
  const single = paths.length === 1

  return (
    <>
      <ul
        aria-label={`Fotos da entrada ${entryLabel}`}
        className={cn(
          'mt-5 grid gap-2',
          single ? 'max-w-lg grid-cols-1' : 'grid-cols-2 sm:grid-cols-3',
        )}
      >
        {paths.map((path, position) => {
          const url = urls.get(path)
          const alt = `Foto ${String(position + 1)} de ${String(paths.length)} da entrada ${entryLabel}`
          return (
            <li
              key={path}
              className={cn(paths.length >= 3 && position === 0 && 'col-span-2 row-span-2')}
            >
              {url === undefined ? (
                <Skeleton className={cn('w-full', single ? 'aspect-[4/3]' : 'aspect-square')} />
              ) : url === null ? (
                <div
                  className={cn(
                    'flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-card/60 p-3 text-center text-xs text-muted-foreground',
                    single ? 'aspect-[4/3]' : 'aspect-square',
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
                  className="block w-full overflow-hidden rounded-md border border-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <img
                    src={url}
                    alt={alt}
                    loading="lazy"
                    decoding="async"
                    onError={() => {
                      onPhotoError(path)
                    }}
                    className={cn(
                      'w-full object-cover transition-opacity hover:opacity-90',
                      single ? 'aspect-[4/3]' : 'aspect-square',
                    )}
                  />
                </button>
              )}
            </li>
          )
        })}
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
