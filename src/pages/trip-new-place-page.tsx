import { PlaceScreen } from '@/features/places/ui/place-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Novo lugar: `/viagens/:tripId/lugares/novo`. */
export function TripNewPlacePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Novo lugar · ${trip.title}`)

  return (
    <section aria-labelledby="new-place-title" className="max-w-3xl">
      <p className="eyebrow">Lugares</p>
      <h2 id="new-place-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Novo lugar
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Busque no Google ou preencha à mão.
      </p>
      <div className="mt-10">
        <PlaceScreen tripId={trip.id} isExample={isExample} destination={trip.destination} />
      </div>
    </section>
  )
}
