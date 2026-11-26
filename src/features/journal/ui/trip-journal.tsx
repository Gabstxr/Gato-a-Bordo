import { NotebookPen, Pencil, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Illustration } from '@/components/illustration'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { formatDayHeading } from '@/features/itinerary/data/itinerary-days'
import {
  filterJournal,
  groupJournalByDay,
  type JournalAuthorFilter,
} from '@/features/journal/data/group-journal'
import { deleteJournalEntry, type JournalFailure } from '@/features/journal/data/journal-api'
import { journalErrorMessage } from '@/features/journal/data/journal-errors'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { useJournalPhotoUrls } from '@/features/journal/data/use-journal-photo-urls'
import { useTripJournal } from '@/features/journal/data/use-trip-journal'
import { useConfirmAction } from '@/hooks/use-confirm-action'
import type { TripbookClient } from '@/lib/supabase'
import { cn } from '@/lib/utils'

import { JournalEntryCard } from './journal-entry-card'
import { readJournalWarning } from './journal-notice'

/** Dias mostrados por vez; "Ver dias anteriores" mostra mais (e só então assina as fotos). */
export const JOURNAL_DAYS_PAGE = 10

const FILTER_OPTIONS: readonly { value: JournalAuthorFilter; label: string }[] = [
  { value: 'all', label: 'De todos' },
  { value: 'mine', label: 'Só as minhas' },
]

type TripJournalProps = {
  tripId: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
}

/** Aba Diário de uma viagem real: memórias agrupadas por dia, como um caderno. */
export function TripJournal({ tripId, startDate, endDate }: TripJournalProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <TripJournalContent
      client={auth.client}
      userId={auth.user.id}
      tripId={tripId}
      startDate={startDate}
      endDate={endDate}
    />
  )
}

type ContentProps = TripJournalProps & { client: TripbookClient; userId: string }

function describeFailure(failure: JournalFailure): string {
  return journalErrorMessage(failure.reason, failure.code)
}

/** Nome do autor: membro atual, quem saiu da viagem ou conta apagada. */
function authorNameOf(entry: JournalEntryView, names: ReadonlyMap<string, string>): string {
  if (entry.createdBy === null) return 'Conta apagada'
  return names.get(entry.createdBy) ?? 'Ex-integrante'
}

function TripJournalContent({ client, userId, tripId, startDate, endDate }: ContentProps) {
  const journal = useTripJournal(client, userId, tripId)
  const [filter, setFilter] = useState<JournalAuthorFilter>('all')
  const [visibleDays, setVisibleDays] = useState(JOURNAL_DAYS_PAGE)
  const [announcement, setAnnouncement] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const warning = readJournalWarning(location.state)
  const focusAfterReload = useRef(false)
  const listRef = useRef<HTMLDivElement>(null)
  const emptyRef = useRef<HTMLDivElement>(null)
  const { retry } = journal

  const entries = journal.status === 'ready' ? journal.data.entries : []
  const groups = groupJournalByDay(filterJournal(entries, filter, userId), startDate, endDate)
  const shownGroups = groups.slice(0, visibleDays)
  const { urls, refresh: refreshPhoto } = useJournalPhotoUrls(
    client,
    shownGroups.flatMap((group) => group.entries.flatMap((entry) => entry.photoPaths)),
  )

  useEffect(() => {
    // Depois de apagar, o botão que tinha o foco some com a recarga: leva o foco para o que sobrou.
    if (focusAfterReload.current && journal.status === 'ready') {
      focusAfterReload.current = false
      ;(emptyRef.current ?? listRef.current)?.focus()
    }
  }, [journal.data, journal.status])

  const remove = useConfirmAction<JournalEntryView, JournalFailure>(async (entry) => {
    const result = await deleteJournalEntry(client, tripId, entry)
    if (result.ok) {
      setAnnouncement('A entrada foi apagada.')
      focusAfterReload.current = true
      retry()
    }
    return result
  }, describeFailure)

  if (journal.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando o diário…</span>
        <Skeleton className="h-11 w-2/3" />
        <Skeleton className="mt-8 h-8 w-1/3" />
        <Skeleton className="mt-4 h-28 w-full" />
        <Skeleton className="mt-3 h-28 w-full" />
      </div>
    )
  }
  if (journal.status === 'error') {
    return (
      <ErrorState
        title="Não foi possível carregar o diário"
        error={journal.error}
        onRetry={journal.retry}
      />
    )
  }

  const { authorNames } = journal.data
  const { isMember } = journal
  const status = (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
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
    </>
  )

  if (entries.length === 0) {
    return (
      <div className="space-y-8">
        {status}
        <div ref={emptyRef} tabIndex={-1} className="outline-none">
          <EmptyState
            icon={NotebookPen}
            illustration="gato-camera"
            headingLevel="h3"
            title="O caderno está em branco"
            description={
              isMember ? (
                <p>
                  Escreva a primeira memória da viagem: um parágrafo, algumas fotos, o que vocês não
                  querem esquecer. Todo o grupo lê.
                </p>
              ) : (
                <p>Quando alguém do grupo escrever uma memória, ela aparece aqui.</p>
              )
            }
            action={
              isMember ? (
                <Button asChild>
                  <Link to="nova">
                    <Plus aria-hidden="true" />
                    Escrever a primeira memória
                  </Link>
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    )
  }

  const hiddenDays = groups.length - shownGroups.length

  return (
    <div className="space-y-8">
      {status}

      {isMember ? (
        <section
          aria-label="Ideia para escrever"
          className="flex flex-col gap-3 rounded-2xl bg-primary-soft p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5"
        >
          <Illustration name="gato-camera" className="w-14 sm:w-16" />
          <div className="min-w-0 flex-1">
            <p className="font-serif text-xl leading-tight text-foreground italic">
              O que fez você sorrir hoje?
            </p>
            <p className="mt-1 font-mono text-xs text-foreground">Uma ideia para começar</p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="nova">
              <Pencil aria-hidden="true" />
              Escrever uma memória
            </Link>
          </Button>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Mostrar entradas" className="flex flex-wrap gap-2">
          {FILTER_OPTIONS.map((option) => {
            const active = filter === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilter(option.value)
                  setVisibleDays(JOURNAL_DAYS_PAGE)
                }}
                className={cn(
                  'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-input bg-transparent text-foreground hover:bg-accent',
                )}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </div>

      <div ref={listRef} tabIndex={-1} className="space-y-10 outline-none">
        {groups.length === 0 ? (
          <div className="border-t border-foreground/15 pt-6">
            <p className="font-serif text-lg">Você ainda não escreveu nada neste diário.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() => {
                setFilter('all')
              }}
            >
              Mostrar de todos
            </Button>
          </div>
        ) : (
          shownGroups.map((group) => {
            const headingId = `diario-dia-${group.day}`
            return (
              <section key={group.day} aria-labelledby={headingId}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <div>
                    <h3 id={headingId} className="text-2xl leading-tight font-normal sm:text-3xl">
                      {formatDayHeading(group.day, group.number)}
                    </h3>
                    {/* Traço de caneta: enfeite. */}
                    <svg
                      aria-hidden="true"
                      width="120"
                      height="8"
                      viewBox="0 0 120 8"
                      className="mt-1 text-terracotta"
                    >
                      <path
                        d="M2 5 C 30 1, 60 8, 118 3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  {isMember ? (
                    <Button asChild variant="link" size="inline" className="min-h-11 text-sm">
                      <Link to={`nova?dia=${group.day}`}>
                        Escrever neste dia
                        <span className="sr-only">
                          : {formatDayHeading(group.day, group.number)}
                        </span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
                <ul className="mt-4 space-y-4">
                  {group.entries.map((entry, index) => (
                    <JournalEntryCard
                      key={entry.id}
                      entry={entry}
                      authorName={authorNameOf(entry, authorNames)}
                      featured={index === 0}
                      canEdit={journal.canEditEntry(entry)}
                      canDelete={journal.canDeleteEntry(entry)}
                      urls={urls}
                      onPhotoError={refreshPhoto}
                      onDelete={remove.open}
                    />
                  ))}
                </ul>
              </section>
            )
          })
        )}

        {hiddenDays > 0 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setVisibleDays((value) => value + JOURNAL_DAYS_PAGE)
            }}
          >
            Ver dias anteriores
            <span className="sr-only"> ({String(hiddenDays)} dias a mais)</span>
          </Button>
        ) : null}
      </div>

      {remove.target ? (
        <ConfirmDialog
          title="Apagar esta entrada?"
          description={
            <p>
              A memória
              {remove.target.title ? <> &ldquo;{remove.target.title}&rdquo;</> : null} e as fotos
              dela saem do diário de todo o grupo. Isso não pode ser desfeito.
            </p>
          }
          confirmLabel="Sim, apagar"
          destructive
          pending={remove.pending}
          error={remove.error}
          returnFocusTo={() => listRef.current}
          onConfirm={() => void remove.confirm()}
          onClose={remove.close}
        />
      ) : null}
    </div>
  )
}
