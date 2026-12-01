import { NotebookPen, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router'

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
  filterJournal,
  groupJournalByDay,
  journalEntryLabel,
  type JournalAuthorFilter,
} from '@/features/journal/data/group-journal'
import { useJournalPhotoUrls } from '@/features/journal/data/use-journal-photo-urls'
import { useTripJournal } from '@/features/journal/data/use-trip-journal'
import type { TripbookClient } from '@/lib/supabase'
import { cn } from '@/lib/utils'

import { JOURNAL_COLLAGE_MAX } from './journal-collage'
import { JournalDayNav } from './journal-day-nav'
import { JournalEntryCard } from './journal-entry-card'
import { JournalPhotoDialog } from './journal-photo-dialog'
import { readJournalWarning } from './journal-notice'

/** Dias mostrados por vez; "Ver mais dias" mostra mais (e só então assina as fotos). */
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

/**
 * Aba Diário de uma viagem real: cada dia é uma folha pautada de caderno (em ordem de data, com
 * uma fileira de dias no topo para pular até cada um), com as memórias escritas uma abaixo da outra; cada memória abre a página dela.
 */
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

function TripJournalContent({ client, userId, tripId, startDate, endDate }: ContentProps) {
  const journal = useTripJournal(client, userId, tripId)
  const [filter, setFilter] = useState<JournalAuthorFilter>('all')
  const [visibleDays, setVisibleDays] = useState(JOURNAL_DAYS_PAGE)
  const location = useLocation()
  const navigate = useNavigate()
  const warning = readJournalWarning(location.state)

  const entries = journal.status === 'ready' ? journal.data.entries : []
  const groups = groupJournalByDay(filterJournal(entries, filter, userId), startDate, endDate)
  const shownGroups = groups.slice(0, visibleDays)
  // Carrossel aberto: a memória e a foto (pelo caminho; se a foto sumir no tempo real, ele some). Só então as fotos fora da colagem são assinadas.
  const [carousel, setCarousel] = useState<{ entryId: string; path: string } | null>(null)
  const carouselEntry = carousel
    ? entries.find((entry) => entry.id === carousel.entryId)
    : undefined
  const { urls, refresh: refreshPhoto } = useJournalPhotoUrls(client, [
    // Na folha só aparecem as fotos da colagem de cada memória.
    ...shownGroups.flatMap((group) =>
      group.entries.flatMap((entry) => entry.photoPaths.slice(0, JOURNAL_COLLAGE_MAX)),
    ),
    ...(carouselEntry?.photoPaths ?? []),
  ])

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
        title="Não conseguimos carregar o diário"
        error={journal.error}
        onRetry={journal.retry}
      />
    )
  }

  const { authorNames } = journal.data
  const { isMember } = journal
  const status = (
    <>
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
        <div>
          <EmptyState
            icon={NotebookPen}
            headingLevel="h3"
            title="O caderno está em branco"
            description={
              isMember ? (
                <p>Escreva a primeira memória: um texto, umas fotos.</p>
              ) : (
                <p>Quando alguém escrever uma memória, ela aparece aqui.</p>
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

      <JournalDayNav
        startDate={startDate}
        endDate={endDate}
        counts={new Map(groups.map((group) => [group.day, group.entries.length]))}
        canWrite={isMember}
        onJump={(day) => {
          const position = groups.findIndex((group) => group.day === day)
          // A folha precisa existir antes de rolar até ela.
          if (position >= visibleDays) {
            flushSync(() => {
              setVisibleDays(position + 1)
            })
          }
          scrollToDay(day)
        }}
      />

      <div className="stagger space-y-10">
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
              <section
                key={group.day}
                aria-labelledby={headingId}
                className="shadow-paper relative overflow-hidden rounded-sm border border-border bg-card py-7 pr-5 pl-12 sm:pr-8 sm:pl-20"
              >
                {/* Folha de caderno: furos e linha de margem, só enfeite. */}
                <div
                  aria-hidden="true"
                  className="absolute inset-y-0 left-3 z-10 flex flex-col justify-around py-10 sm:left-5"
                >
                  {[0, 1, 2].map((hole) => (
                    <span
                      key={hole}
                      className="size-3.5 rounded-full border border-border bg-background shadow-[inset_0_1px_2px_rgb(var(--shadow-color)/0.25)]"
                    />
                  ))}
                </div>
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-9 z-10 w-px bg-terracotta-deco/60 sm:left-14"
                />
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <div>
                    <h3
                      id={headingId}
                      tabIndex={-1}
                      className="scroll-mt-32 text-2xl leading-tight font-normal outline-none sm:text-3xl lg:scroll-mt-20"
                    >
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
                <ul className="mt-6 space-y-8 divide-y divide-dashed divide-border [&>li:not(:first-child)]:pt-8">
                  {group.entries.map((entry) => (
                    <JournalEntryCard
                      key={entry.id}
                      entry={entry}
                      authorName={authorNameOf(entry, authorNames)}
                      urls={urls}
                      onPhotoError={refreshPhoto}
                      onOpenPhotos={(index) => {
                        setCarousel({ entryId: entry.id, path: entry.photoPaths[index] ?? '' })
                      }}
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
            Ver mais dias
            <span className="sr-only"> ({String(hiddenDays)} dias a mais)</span>
          </Button>
        ) : null}
      </div>

      {carousel && carouselEntry && carouselEntry.photoPaths.includes(carousel.path) ? (
        <JournalPhotoDialog
          photos={carouselEntry.photoPaths.map((path) => ({ path, url: urls.get(path) }))}
          index={carouselEntry.photoPaths.indexOf(carousel.path)}
          entryLabel={journalEntryLabel(carouselEntry, authorNameOf(carouselEntry, authorNames))}
          onPhotoError={refreshPhoto}
          onIndexChange={(index) => {
            setCarousel({ entryId: carouselEntry.id, path: carouselEntry.photoPaths[index] ?? '' })
          }}
          onClose={() => {
            setCarousel(null)
          }}
        />
      ) : null}
    </div>
  )
}

/** Rola até a folha do dia (suave, salvo "reduzir movimento") e põe o foco no título dela. */
function scrollToDay(day: string) {
  const heading = document.getElementById(`diario-dia-${day}`)
  if (!heading) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  heading.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  heading.focus({ preventScroll: true })
}
