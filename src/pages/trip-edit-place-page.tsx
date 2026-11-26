import { useParams } from 'react-router'

import { PlaceScreen } from '@/features/places/ui/place-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Editar lugar: `/viagens/:tripId/lugares/:placeId`. */
export function TripEditPlacePage() {
  const { trip, isExample } = useTripOutlet()
  const { placeId } = useParams()
  useDocumentTitle(`Editar lugar · ${trip.title}`)

  return (
    <section aria-labelledby="edit-place-title" className="max-w-3xl">
      <p className="eyebrow">Lugares</p>
      <h2 id="edit-place-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Editar lugar
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Ajuste o nome, a categoria ou as observações.
      </p>
      <div className="mt-10">
        <PlaceScreen
          tripId={trip.id}
          isExample={isExample}
          destination={trip.destination}
          placeId={placeId ?? ''}
        />
      </div>
    </section>
  )
}
