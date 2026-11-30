import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { tripTimeBadge } from '@/features/trips/overview/overview-data'
import { TripDashboard } from '@/features/trips/overview/trip-dashboard'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { canEditTrip, useMyTripRole } from '@/features/trips/use-my-trip-role'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { toDateOnly } from '@/lib/dates'

/** Visão geral: painel da viagem com números, roteiro, gastos, lugares, acertos e uma dica. */
export function TripOverviewPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(trip.title)
  const role = useMyTripRole(isExample ? null : trip.id)
  const canEdit = role.status === 'ready' && canEditTrip(role.data)
  // Fixado ao abrir a página: depois da meia-noite, o selo e a dica mudam ao recarregar.
  const [today] = useState(() => toDateOnly(new Date()))
  const badge = tripTimeBadge(trip, today)

  return (
    <section aria-labelledby="overview-title" className="min-w-0">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="eyebrow">Visão geral</p>
          <h2
            id="overview-title"
            className="mt-2 text-[2rem] leading-tight font-normal break-words sm:text-[2.5rem]"
          >
            {trip.title}
          </h2>
          <p className="mt-1 text-[0.9375rem] text-muted-foreground">{trip.destination}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {badge ? (
            <Badge variant="default" className="px-3 py-1 text-[0.8125rem]">
              {badge}
            </Badge>
          ) : null}
          {canEdit ? (
            <Link
              to="editar"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary-ink underline-offset-4 hover:underline"
            >
              <Pencil aria-hidden="true" className="size-4" />
              Editar viagem
            </Link>
          ) : null}
        </div>
      </header>

      <div className="mt-8">
        <TripDashboard trip={trip} isExample={isExample} canEdit={canEdit} today={today} />
      </div>
    </section>
  )
}
