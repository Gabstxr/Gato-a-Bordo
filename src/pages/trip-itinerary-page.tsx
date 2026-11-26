import { Route } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripItinerary } from '@/features/itinerary/ui/trip-itinerary'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Roteiro": o dia a dia da viagem. */
export function TripItineraryPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Roteiro · ${trip.title}`)

  return (
    <section aria-labelledby="itinerary-title" className="max-w-3xl">
      <p className="eyebrow">Roteiro</p>
      <h2 id="itinerary-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Dia a dia
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Horários, trajetos e reservas, na ordem em que acontecem.
      </p>

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Route}
            headingLevel="h3"
            title="Aqui fica o roteiro da viagem"
            description={
              <>
                <p>
                  Numa viagem sua, esta página reúne um bloco por dia, com atividades, refeições,
                  transportes e hospedagem, na ordem em que acontecem.
                </p>
                <p className="mt-3">
                  Dono e editores montam e reordenam o roteiro. A pré-visualização não tem itens de
                  verdade.
                </p>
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
