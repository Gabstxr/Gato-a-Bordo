import { MapPin } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripPlaces } from '@/features/places/ui/trip-places'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Lugares": os endereços que o grupo quer conhecer. */
export function TripPlacesPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Lugares · ${trip.title}`)

  return (
    <section aria-labelledby="places-title" className="max-w-3xl">
      <p className="eyebrow">Lugares</p>
      <h2 id="places-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Onde queremos ir
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Restaurantes, museus e mirantes do grupo, num só caderno.
      </p>

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={MapPin}
            headingLevel="h3"
            title="Aqui ficam os lugares da viagem"
            description={
              <>
                <p>
                  Numa viagem sua, esta página reúne os endereços que o grupo quer conhecer,
                  agrupados por bairro ou cidade, com link para o Google Maps.
                </p>
                <p className="mt-3">
                  Dono e editores salvam lugares e marcam o que já foi visitado. A pré-visualização
                  não tem lugares de verdade.
                </p>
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
