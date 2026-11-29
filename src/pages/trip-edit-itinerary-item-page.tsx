import { useParams } from 'react-router'

import { ItineraryScreen } from '@/features/itinerary/ui/itinerary-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Editar item do roteiro: `/viagens/:tripId/roteiro/:itemId`. */
export function TripEditItineraryItemPage() {
  const { trip, isExample } = useTripOutlet()
  const { itemId } = useParams()
  useDocumentTitle(`Editar item do roteiro · ${trip.title}`)

  return (
    <section aria-labelledby="edit-itinerary-title" className="max-w-3xl">
      <p className="eyebrow">Roteiro</p>
      <h2 id="edit-itinerary-title" className="mt-3 text-[2.5rem] leading-tight sm:text-5xl">
        Editar item
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Ajuste o dia, o horário, o local ou a reserva.
      </p>
      <div className="mt-10">
        <ItineraryScreen
          tripId={trip.id}
          startDate={trip.startDate}
          endDate={trip.endDate}
          destination={trip.destination}
          isExample={isExample}
          itemId={itemId ?? ''}
        />
      </div>
    </section>
  )
}
