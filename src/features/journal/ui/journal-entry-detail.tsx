import { ArrowLeft, ArrowRight, NotebookPen, Pencil, Trash2 } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'

import { BackLink } from '@/components/back-link'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { formatDayHeading } from '@/features/itinerary/data/itinerary-days'
import {
  authorNameOf,
  groupJournalByDay,
  journalEntryLabel,
  tripDayNumber,
} from '@/features/journal/data/group-journal'
import { deleteJournalEntry, type JournalFailure } from '@/features/journal/data/journal-api'
import { journalErrorMessage } from '@/features/journal/data/journal-errors'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { useJournalPhotoUrls } from '@/features/journal/data/use-journal-photo-urls'
import { useTripJournal } from '@/features/journal/data/use-trip-journal'
import { useConfirmAction } from '@/hooks/use-confirm-action'
import { formatInstant } from '@/lib/dates'
import type { TripbookClient } from '@/lib/supabase'

import { readJournalWarning } from './journal-notice'
import { JournalPhotoGrid } from './journal-photo-grid'

type JournalEntryDetailProps = {
  tripId: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  entryId: string
}

/** Página de uma memória: texto inteiro, todas as fotos, editar e apagar. */
export function JournalEntryDetail(props: JournalEntryDetailProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h2" />
  return <JournalEntryDetailContent {...props} client={auth.client} userId={auth.user.id} />
}

type ContentProps = JournalEntryDetailProps & { client: TripbookClient; userId: string }

function JournalEntryDetailContent({
  client,
  userId,
  tripId,
  startDate,
  endDate,
  entryId,
}: ContentProps) {
  const journal = useTripJournal(client, userId, tripId)
  const navigate = useNavigate()
  const location = useLocation()
  const warning = readJournalWarning(location.state)
  const listTo = `/viagens/${tripId}/diario`

  const entries = journal.status === 'ready' ? journal.data.entries : []
  // Mesma ordem da grade (dias do mais recente ao mais antigo; no dia, na ordem escrita).
  const ordered = groupJournalByDay(entries, startDate, endDate).flatMap((group) => group.entries)
  const index = ordered.findIndex((item) => item.id === entryId)
  const entry = ordered[index]
  const { urls, refresh: refreshPhoto } = useJournalPhotoUrls(client, entry?.photoPaths ?? [])

  const remove = useConfirmAction<JournalEntryView, JournalFailure>(
    async (target) => {
      const result = await deleteJournalEntry(client, tripId, target)
      if (result.ok) void navigate(listTo, { replace: true })
      return result
    },
    (failure) => journalErrorMessage(failure.reason, failure.code),
  )

  if (journal.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando a memória…</span>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="mt-4 h-12 w-2/3" />
        <Skeleton className="mt-8 h-40 w-full" />
      </div>
    )
  }
  if (journal.status === 'error') {
    return (
      <ErrorState
        title="Não conseguimos carregar a memória"
        error={journal.error}
        onRetry={journal.retry}
      />
    )
  }
  if (!entry) {
    return (
      <EmptyState
        icon={NotebookPen}
        headingLevel="h2"
        title="Memória não encontrada"
        description={<p>Esta memória não existe mais ou foi apagada por outra pessoa.</p>}
        action={<BackLink to={listTo} label="Voltar ao diário" />}
      />
    )
  }

  const authorName = authorNameOf(entry, journal.data.authorNames)
  const label = journalEntryLabel(entry, authorName)
  const canEdit = journal.canEditEntry(entry)
  const canDelete = journal.canDeleteEntry(entry)
  const previous = index > 0 ? ordered[index - 1] : undefined
  const next = ordered[index + 1]

  return (
    <div className="space-y-8">
      {warning ? (
        <FormAlert tone="warning">
          <p>{warning}</p>
          <Button
            type="button"
            variant="link"
            size="inline"
            className="mt-1 min-h-11"
            onClick={() => {
              void navigate('.', { replace: true, state: null })
            }}
          >
            Entendi
          </Button>
        </FormAlert>
      ) : null}

      <article aria-labelledby="memoria-titulo" className="max-w-3xl">
        <p className="eyebrow">
          {formatDayHeading(entry.day, tripDayNumber(entry.day, startDate, endDate))}
        </p>
        <h2
          id="memoria-titulo"
          className="mt-3 text-[2.25rem] leading-tight break-words sm:text-5xl"
        >
          {label}
        </h2>
        <p className="mt-3 font-mono text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{authorName}</span>
          {' · '}
          <time dateTime={entry.createdAt}>{formatInstant(entry.createdAt)}</time>
        </p>

        <div className="mt-8 border-l-2 border-terracotta-deco pl-4 sm:pl-6">
          <p className="text-lg leading-relaxed break-words whitespace-pre-line">{entry.body}</p>
        </div>

        <JournalPhotoGrid
          paths={entry.photoPaths}
          urls={urls}
          entryLabel={label}
          onPhotoError={refreshPhoto}
        />

        {canEdit || canDelete ? (
          <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-dashed border-border pt-4">
            {canEdit ? (
              <Button asChild variant="outline">
                <Link to="editar">
                  <Pencil aria-hidden="true" />
                  Editar
                </Link>
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                onClick={() => {
                  remove.open(entry)
                }}
              >
                <Trash2 aria-hidden="true" />
                Apagar
              </Button>
            ) : null}
          </div>
        ) : null}
      </article>

      <nav
        aria-label="Outras memórias"
        className="flex max-w-3xl flex-wrap justify-between gap-3 border-t border-border pt-6"
      >
        {previous ? (
          <Button asChild variant="ghost" className="-ml-3">
            <Link to={`${listTo}/${previous.id}`}>
              <ArrowLeft aria-hidden="true" />
              Anterior
              <span className="sr-only">
                : {journalEntryLabel(previous, authorNameOf(previous, journal.data.authorNames))}
              </span>
            </Link>
          </Button>
        ) : (
          <span />
        )}
        {next ? (
          <Button asChild variant="ghost" className="-mr-3">
            <Link to={`${listTo}/${next.id}`}>
              Próxima
              <span className="sr-only">
                : {journalEntryLabel(next, authorNameOf(next, journal.data.authorNames))}
              </span>
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
      </nav>

      {remove.target ? (
        <ConfirmDialog
          title="Apagar esta memória?"
          description={
            <p>
              A memória
              {remove.target.title ? <> &ldquo;{remove.target.title}&rdquo;</> : null} e as fotos
              dela saem do diário. Isso não pode ser desfeito.
            </p>
          }
          confirmLabel="Sim, apagar"
          destructive
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => void remove.confirm()}
          onClose={remove.close}
        />
      ) : null}
    </div>
  )
}
