import { Pencil, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { formatInstant } from '@/lib/dates'

import { JournalPhotoGrid } from './journal-photo-grid'

/** Textos maiores que isto (ou com muitas linhas) ficam recolhidos, com "Continuar lendo". */
const JOURNAL_BODY_PREVIEW_CHARS = 600
const JOURNAL_BODY_PREVIEW_LINES = 8

function isLongJournalBody(body: string): boolean {
  return (
    body.length > JOURNAL_BODY_PREVIEW_CHARS || body.split('\n').length > JOURNAL_BODY_PREVIEW_LINES
  )
}

type JournalEntryCardProps = {
  entry: JournalEntryView
  authorName: string
  /** Primeira memória do dia: a foto única ganha moldura girada e fita. */
  featured?: boolean
  canEdit: boolean
  canDelete: boolean
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  onDelete: (entry: JournalEntryView) => void
}

/** Uma memória: título em serifa, autor, texto como citação, fotos e as ações permitidas. */
export function JournalEntryCard({
  entry,
  authorName,
  featured = false,
  canEdit,
  canDelete,
  urls,
  onPhotoError,
  onDelete,
}: JournalEntryCardProps) {
  const bodyId = useId()
  const [expanded, setExpanded] = useState(false)
  const long = isLongJournalBody(entry.body)
  const label = entry.title ?? `de ${authorName}`

  return (
    <li className="shadow-paper rounded-2xl border border-border bg-card p-4 sm:p-5">
      <article aria-label={`Entrada ${label}`}>
        {entry.title ? (
          <h4 className="font-serif text-2xl leading-snug font-normal break-words">
            {entry.title}
          </h4>
        ) : null}

        <div className="mt-3 border-l-2 border-terracotta-deco pl-4">
          <p
            id={bodyId}
            className={`font-serif text-[1.0625rem] leading-relaxed break-words whitespace-pre-line ${
              long && !expanded ? 'line-clamp-6' : ''
            }`}
          >
            {entry.body}
          </p>
          {long ? (
            <Button
              type="button"
              variant="link"
              size="inline"
              className="mt-1 min-h-11 text-sm"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => {
                setExpanded((value) => !value)
              }}
            >
              {expanded ? 'Recolher' : 'Continuar lendo'}
              <span className="sr-only"> a entrada {label}</span>
            </Button>
          ) : null}
        </div>

        <JournalPhotoGrid
          paths={entry.photoPaths}
          urls={urls}
          entryLabel={label}
          featured={featured}
          onPhotoError={onPhotoError}
        />

        <footer className="mt-4 border-t border-dashed border-border pt-3 font-mono text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{authorName}</span>
          {' · '}
          <time dateTime={entry.createdAt}>{formatInstant(entry.createdAt)}</time>
        </footer>

        {canEdit || canDelete ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-2">
            {canEdit ? (
              <Button asChild variant="ghost" className="-ml-3">
                <Link to={entry.id}>
                  <Pencil aria-hidden="true" />
                  Editar
                  <span className="sr-only"> a entrada {label}</span>
                </Link>
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  onDelete(entry)
                }}
              >
                <Trash2 aria-hidden="true" />
                Apagar
                <span className="sr-only"> a entrada {label}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </article>
    </li>
  )
}
