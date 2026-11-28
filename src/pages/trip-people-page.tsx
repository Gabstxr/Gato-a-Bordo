import { Users } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripPeople } from '@/features/members/trip-people'
import { TripTabHeader } from '@/features/trips/trip-tab-header'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Pessoas": quem faz parte da viagem, convites e papéis. */
export function TripPeoplePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Pessoas · ${trip.title}`)

  return (
    <section aria-labelledby="people-title">
      <TripTabHeader
        id="people-title"
        eyebrow="Pessoas"
        title="Quem vai junto"
        subtitle="O grupo da viagem e o papel de cada um."
        illustration="gato-passaporte"
      />

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Users}
            headingLevel="h3"
            title="Aqui ficam as pessoas da viagem"
            description={
              <>
                <p>Mostra quem vai e o papel de cada um.</p>
                <p className="mt-3">No exemplo, as pessoas não são de verdade.</p>
              </>
            }
          />
        ) : (
          <TripPeople tripId={trip.id} />
        )}
      </div>
    </section>
  )
}
