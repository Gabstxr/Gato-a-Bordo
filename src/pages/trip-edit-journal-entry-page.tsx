import { useParams } from 'react-router'

import { JournalScreen } from '@/features/journal/ui/journal-screen'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Editar entrada: `/viagens/:tripId/diario/:entryId`. */
export function TripEditJournalEntryPage() {
  const { trip, isExample } = useTripOutlet()
  const { entryId } = useParams()
  useDocumentTitle(`Editar memória · ${trip.title}`)

  return (
    <section aria-labelledby="edit-journal-title" className="max-w-3xl">
      <p className="eyebrow">Diário</p>
      <h2
        id="edit-journal-title"
        className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl"
      >
        Editar memória
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Ajuste o texto, o dia ou as fotos.
      </p>
      <div className="mt-10">
        <JournalScreen
          tripId={trip.id}
          startDate={trip.startDate}
          endDate={trip.endDate}
          isExample={isExample}
          entryId={entryId ?? ''}
        />
      </div>
    </section>
  )
}
