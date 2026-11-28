import { MapPin } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripPlaces } from '@/features/places/ui/trip-places'
import { TripTabHeader } from '@/features/trips/trip-tab-header'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Lugares": os endereços que o grupo quer conhecer. */
export function TripPlacesPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Lugares · ${trip.title}`)

  return (
    <section aria-labelledby="places-title">
      <TripTabHeader
        id="places-title"
        eyebrow="Lugares"
        title="Onde queremos ir"
        subtitle="Restaurantes, museus e mirantes do grupo, num só caderno."
        illustration="gato-globo"
      />

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={MapPin}
            headingLevel="h3"
            title="Aqui ficam os lugares da viagem"
            description={
              <>
                <p>Mostra os lugares por bairro ou cidade, com link para o mapa.</p>
                <p className="mt-3">No exemplo, os lugares não são de verdade.</p>
              </>
            }
          />
        ) : (
          <TripPlaces tripId={trip.id} />
        )}
      </div>
    </section>
  )
}
