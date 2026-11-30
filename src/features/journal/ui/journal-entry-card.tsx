import { ImageOff, Images } from 'lucide-react'
import { Link } from 'react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { journalEntryLabel } from '@/features/journal/data/group-journal'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { formatInstant } from '@/lib/dates'
import { cn } from '@/lib/utils'

type JournalEntryCardProps = {
  entry: JournalEntryView
  authorName: string
  /** Só a primeira foto (a capa) é assinada na lista. Ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
}

/**
 * Resumo de uma memória na grade do Diário: a primeira foto como capa, o título, umas linhas do
 * texto e quem escreveu. O cartão inteiro leva à página da memória, com tudo.
 */
export function JournalEntryCard({ entry, authorName, urls, onPhotoError }: JournalEntryCardProps) {
  const label = journalEntryLabel(entry, authorName)
  const cover = entry.photoPaths[0]
  const coverUrl = cover === undefined ? undefined : urls.get(cover)
  const photoCount = entry.photoPaths.length

  return (
    <li>
      <article
        aria-label={`Memória ${label}`}
        className="group shadow-paper relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card transition-[border-color,translate] hover:border-input has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring motion-safe:active:translate-y-px"
      >
        {cover !== undefined ? (
          <div className="relative aspect-[4/3] bg-muted">
            {coverUrl === undefined ? (
              <Skeleton className="size-full rounded-none" />
            ) : coverUrl === null ? (
              <div className="flex size-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
                <ImageOff aria-hidden="true" className="size-5" strokeWidth={1.5} />
                Foto indisponível
              </div>
            ) : (
              <img
                src={coverUrl}
                alt=""
                loading="lazy"
                decoding="async"
                onError={() => {
                  onPhotoError(cover)
                }}
                className="size-full object-cover transition-opacity group-hover:opacity-90"
              />
            )}
            {photoCount > 1 ? (
              <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-scrim/70 px-2 py-1 font-mono text-xs text-scrim-foreground">
                <Images aria-hidden="true" className="size-3.5" />
                {photoCount} fotos
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-1 flex-col p-4 sm:p-5">
          <h4 className="font-serif text-xl leading-snug font-normal break-words">
            <Link
              to={entry.id}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {label}
            </Link>
          </h4>
          <p
            className={cn(
              'mt-2 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line text-muted-foreground',
              // Sem capa, o texto ocupa o lugar da foto.
              cover === undefined ? 'line-clamp-6' : 'line-clamp-3',
            )}
          >
            {entry.body}
          </p>
          <p className="mt-auto pt-4 font-mono text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{authorName}</span>
            {' · '}
            <time dateTime={entry.createdAt}>{formatInstant(entry.createdAt)}</time>
            {photoCount === 1 ? <span className="sr-only"> · 1 foto</span> : null}
          </p>
        </div>
      </article>
    </li>
  )
}
