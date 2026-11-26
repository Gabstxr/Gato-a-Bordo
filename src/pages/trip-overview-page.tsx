import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import {
  IMPLEMENTED_NOTEBOOKS,
  notebookNumber,
  TRIP_NOTEBOOKS,
} from '@/features/trips/trip-modules'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { formatDateRange, formatDuration, tripDurationDays } from '@/lib/dates'
import { formatCents } from '@/lib/money'

export function TripOverviewPage() {
  const { trip } = useTripOutlet()
  useDocumentTitle(trip.title)

  const days = tripDurationDays(trip.startDate, trip.endDate)
  const details = [
    { term: 'Destino', value: trip.destination },
    { term: 'Período', value: formatDateRange(trip.startDate, trip.endDate) },
    { term: 'Duração', value: days ? formatDuration(days) : '' },
    {
      term: 'Orçamento',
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

        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {TRIP_NOTEBOOKS.map((module) => {
            const Icon = module.icon
            return (
              <li key={module.slug}>
                <Card className="group relative flex h-full flex-col p-5 transition-colors hover:border-input has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring sm:p-6">
                  <div className="flex items-start justify-between">
                    <span
                      aria-hidden="true"
                      className="font-serif text-[2rem] leading-none font-light text-terracotta"
                    >
                      {notebookNumber(module.slug)}
                    </span>
                    <Icon aria-hidden="true" className="size-5 text-primary" strokeWidth={1.5} />
                  </div>
                  <h3 className="mt-6 text-2xl leading-tight font-normal">
                    <Link
                      to={module.path}
                      preventScrollReset
                      className="outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {module.label}
                    </Link>
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {module.description}
                  </p>
                  <div className="mt-auto flex items-center pt-6">
                    {IMPLEMENTED_NOTEBOOKS.has(module.slug) ? null : (
                      <Badge variant="outline">Em preparação</Badge>
                    )}
                    <ArrowUpRight
                      aria-hidden="true"
                      className="ml-auto size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    />
                  </div>
                </Card>
              </li>
            )
          })}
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
              <dd className="mt-1 font-serif text-lg">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
