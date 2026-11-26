import { ImageOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { PhotoFrame } from '@/components/photo-frame'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import { JournalPhotoDialog, type DialogPhoto } from './journal-photo-dialog'

/** Miniaturas mostradas por entrada (a quarta vira "+N" quando há mais fotos). */
const MOSAIC_TILES = 4

type JournalPhotoGridProps = {
  /** Destaque do dia: a foto única ganha moldura girada e fita. */
  featured?: boolean
  paths: readonly string[]
  /** Resolvidas: ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  /** Como a entrada é chamada no texto alternativo. */
  entryLabel: string
  /** Uma imagem não carregou (a URL assinada pode ter expirado): peça uma nova. */
  onPhotoError: (path: string) => void
}

/** Fotos da entrada em grade editorial: miniaturas que abrem a foto grande. */
export function JournalPhotoGrid({
  paths,
  urls,
  entryLabel,
  onPhotoError,
  featured = false,
}: JournalPhotoGridProps) {
  const [openPath, setOpenPath] = useState<string | null>(null)
  if (paths.length === 0) return null

  const available: DialogPhoto[] = paths.flatMap((path) => {
    const url = urls.get(path)
    return url ? [{ path, url }] : []
  })
  const openIndex = openPath === null ? -1 : available.findIndex((photo) => photo.path === openPath)
  const single = paths.length === 1
  const total = paths.length
  /** Mosaico: no máximo 4 miniaturas; a última mostra "+N" e a galeria abre com todas. */
  const visible = paths.slice(0, MOSAIC_TILES)
  const hidden = total - visible.length

  /** A foto única ganha moldura (e, no destaque, rotação e fita); as de mosaico ficam retas. */
  const wrap = (node: ReactNode, loaded: boolean) =>
    single ? <PhotoFrame featured={featured && loaded}>{node}</PhotoFrame> : node
  const moreLabel = `mais ${String(hidden)} ${hidden === 1 ? 'foto' : 'fotos'} na galeria`
  const firstAvailable = available[0]

  /** "+N" sobre uma miniatura que não carregou: continua dando acesso à galeria. */
  const moreOverlay = (
    <>
      {firstAvailable ? (
        <button
          type="button"
          onClick={() => {
            setOpenPath(firstAvailable.path)
          }}
          className="absolute inset-0 grid place-items-center rounded-xs bg-scrim/60 text-lg font-semibold text-scrim-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span aria-hidden="true">+{hidden}</span>
          <span className="sr-only">Ver {moreLabel}</span>
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center rounded-xs bg-scrim/60 text-lg font-semibold text-scrim-foreground"
        >
          +{hidden}
        </span>
      )}
      {firstAvailable ? null : <span className="sr-only">{moreLabel}</span>}
    </>
  )

  const tiles = visible.map((path, position) => {
    const url = urls.get(path)
    const alt = `Foto ${String(position + 1)} de ${String(total)} da entrada ${entryLabel}`
    const ratioClass = single
      ? 'aspect-[4/3]'
      : total === 3 && position === 0
        ? 'aspect-[16/9]'
        : 'aspect-square'
    const more = hidden > 0 && position === visible.length - 1
    return (
      <li key={path} className={cn(total === 3 && position === 0 && 'col-span-2')}>
        {wrap(
          url === undefined ? (
            <div className="relative">
              <Skeleton className={cn('w-full', ratioClass)} />
              {more ? moreOverlay : null}
            </div>
          ) : url === null ? (
            <div className="relative">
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
              {more ? moreOverlay : null}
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
                className={cn(
                  'w-full object-cover transition-opacity hover:opacity-90',
                  ratioClass,
                )}
              />
              {more ? (
                <>
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 grid place-items-center bg-scrim/60 text-lg font-semibold text-scrim-foreground"
                  >
                    +{hidden}
                  </span>
                  <span className="sr-only">: {moreLabel}</span>
                </>
              ) : null}
            </button>
          ),
          typeof url === 'string',
        )}
      </li>
    )
  })

  return (
    <>
      <ul
        aria-label={`Fotos da entrada ${entryLabel}`}
        className={cn('mt-5', single ? 'max-w-sm' : 'grid max-w-lg grid-cols-2 gap-2')}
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
