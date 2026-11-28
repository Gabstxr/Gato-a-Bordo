import { Route } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripItinerary } from '@/features/itinerary/ui/trip-itinerary'
import { TripTabHeader } from '@/features/trips/trip-tab-header'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Roteiro": o dia a dia da viagem. */
export function TripItineraryPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Roteiro · ${trip.title}`)

  return (
    <section aria-labelledby="itinerary-title">
      <TripTabHeader
        id="itinerary-title"
        eyebrow="Roteiro"
        title="Dia a dia"
        subtitle="Horários, trajetos e reservas, na ordem em que acontecem."
        illustration="gato-mochila-mapa"
      />

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Route}
            headingLevel="h3"
            title="Aqui fica o roteiro da viagem"
            description={
              <>
                <p>Mostra o que fazer em cada dia, na ordem.</p>
                <p className="mt-3">No exemplo, os itens não são de verdade.</p>
              </>
            }
          />
        ) : (
          <TripItinerary tripId={trip.id} startDate={trip.startDate} endDate={trip.endDate} />
        )}
      </div>
    </section>
  )
}
