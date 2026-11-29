import { ItineraryScreen } from '@/features/itinerary/ui/itinerary-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Novo item do roteiro: `/viagens/:tripId/roteiro/novo` (aceita `?dia=YYYY-MM-DD`). */
export function TripNewItineraryItemPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Novo item do roteiro · ${trip.title}`)

  return (
    <section aria-labelledby="new-itinerary-title" className="max-w-3xl">
      <p className="eyebrow">Roteiro</p>
      <h2 id="new-itinerary-title" className="mt-3 text-[2.5rem] leading-tight sm:text-5xl">
        Novo item
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        O que acontece, quando e onde.
      </p>
      <div className="mt-10">
        <ItineraryScreen
          tripId={trip.id}
          startDate={trip.startDate}
          endDate={trip.endDate}
          destination={trip.destination}
          isExample={isExample}
        />
      </div>
    </section>
  )
}
