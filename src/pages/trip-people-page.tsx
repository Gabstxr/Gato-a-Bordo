import { Users } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripPeople } from '@/features/members/trip-people'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Pessoas": quem faz parte da viagem, convites e papéis. */
export function TripPeoplePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Pessoas · ${trip.title}`)

  return (
    <section aria-labelledby="people-title" className="max-w-3xl">
      <p className="eyebrow">Pessoas</p>
      <h2 id="people-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Quem vai junto
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        O grupo da viagem e o papel de cada um.
      </p>

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Users}
            headingLevel="h3"
            title="Aqui ficam as pessoas da viagem"
            description={
              <>
                <p>
                  Numa viagem sua, esta página lista quem participa, com o papel de cada um (Dono,
                  Editor ou Leitor).
                </p>
                <p className="mt-3">
                  O dono gera links de convite, muda papéis e remove pessoas; editores e leitores
                  podem sair da viagem. A pré-visualização não tem pessoas de verdade.
                </p>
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
