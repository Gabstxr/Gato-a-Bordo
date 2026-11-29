import { ArrowUpRight, Pencil, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'

import { Illustration } from '@/components/illustration'
import type { IllustrationName } from '@/components/illustrations/registry'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import {
  IMPLEMENTED_NOTEBOOKS,
  notebookNumber,
  TRIP_NOTEBOOKS,
  type TripModuleSlug,
} from '@/features/trips/trip-modules'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { canEditTrip, useMyTripRole } from '@/features/trips/use-my-trip-role'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { formatDateRange, formatDuration, tripDurationDays } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import { cn } from '@/lib/utils'

/** Aba colorida à esquerda da ficha; decorativa (o número e o nome já identificam o caderno). */
const NOTEBOOK_TAB: Partial<Record<TripModuleSlug, string>> = {
  financeiro: 'border-l-primary',
  roteiro: 'border-l-terracotta-deco',
  lugares: 'border-l-lagoon',
  diario: 'border-l-primary-ink',
}

/** Ícone desenhado de cada caderno; o Financeiro mantém o ícone da biblioteca. */
const NOTEBOOK_ILLUSTRATION: Partial<Record<TripModuleSlug, IllustrationName>> = {
  roteiro: 'icone-mapa',
  diario: 'icone-camera',
  lugares: 'icone-farol',
}

function NotebookIcon({ slug, icon: Icon }: { slug: TripModuleSlug; icon: LucideIcon }) {
  const drawing = NOTEBOOK_ILLUSTRATION[slug]
  if (drawing) return <Illustration name={drawing} className="w-9 text-foreground/70" />
  return <Icon aria-hidden="true" className="size-6 text-muted-foreground" strokeWidth={1.4} />
}

export function TripOverviewPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(trip.title)
  const role = useMyTripRole(isExample ? null : trip.id)
  const canEdit = role.status === 'ready' && canEditTrip(role.data)

  const days = tripDurationDays(trip.startDate, trip.endDate)
  const details = [
    { term: 'Destino', value: trip.destination, mono: false },
    { term: 'Período', value: formatDateRange(trip.startDate, trip.endDate), mono: true },
    { term: 'Duração', value: days ? formatDuration(days) : '', mono: true },
    {
      term: 'Orçamento',
      mono: true,
      value: trip.budgetCents === null ? '' : formatCents(trip.budgetCents, trip.currency),
    },
  ].filter((item) => item.value !== '')

  return (
    <div className="grid gap-14 lg:grid-cols-[1fr_16rem] lg:gap-16">
      <section aria-labelledby="overview-title" className="min-w-0">
        <p className="eyebrow">Visão geral</p>
        <h2
          id="overview-title"
          className="mt-3 text-[2rem] leading-tight font-normal sm:text-[2.5rem]"
        >
          O índice da viagem
        </h2>
        <p className="mt-3 max-w-lg font-serif text-lg leading-snug text-muted-foreground italic">
          Cada caderno guarda uma parte da história. Escolha por onde começar.
        </p>

        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {TRIP_NOTEBOOKS.map((module) => (
            <li key={module.slug}>
              <Card
                className={cn(
                  'group shadow-paper relative grid h-full grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border-l-6 px-4 py-3 transition-colors hover:border-y-input hover:border-r-input has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring motion-safe:active:translate-y-px',
                  NOTEBOOK_TAB[module.slug] ?? 'border-l-border',
                )}
              >
                <span
                  aria-hidden="true"
                  className="font-serif text-2xl leading-none font-normal text-terracotta"
                >
                  {notebookNumber(module.slug)}
                </span>
                <div className="min-w-0">
                  <h3 className="text-xl leading-tight font-normal">
                    <Link
                      to={module.path}
                      className="outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {module.label}
                    </Link>
                  </h3>
                  <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                    {module.description}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <NotebookIcon slug={module.slug} icon={module.icon} />
                  {IMPLEMENTED_NOTEBOOKS.has(module.slug) ? null : (
                    <Badge variant="outline">Em preparação</Badge>
                  )}
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-ink"
                  />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="details-title">
        <h2 id="details-title" className="eyebrow font-sans">
          Sobre a viagem
        </h2>
        <dl className="mt-4 border-t border-foreground/15">
          {details.map((item) => (
            <div key={item.term} className="border-b border-border py-4">
              <dt className="text-xs text-muted-foreground">{item.term}</dt>
              <dd className={cn('mt-1', item.mono ? 'font-mono text-base' : 'font-serif text-lg')}>
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
        {canEdit ? (
          <Link
            to="editar"
            className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary-ink underline-offset-4 hover:underline"
          >
            <Pencil aria-hidden="true" className="size-4" />
            Editar viagem
          </Link>
        ) : null}
      </section>
    </div>
  )
}
