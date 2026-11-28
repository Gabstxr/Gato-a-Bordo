import { NotebookPen } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripJournal } from '@/features/journal/ui/trip-journal'
import { TripTabHeader } from '@/features/trips/trip-tab-header'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Diário": as memórias do grupo, com texto e fotos. */
export function TripJournalPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Diário · ${trip.title}`)

  return (
    <section aria-labelledby="journal-title">
      <TripTabHeader
        id="journal-title"
        eyebrow="Diário"
        title="O que não vamos esquecer"
        subtitle="Memórias e fotografias escritas pelo caminho, para reler depois."
        illustration="gato-camera"
      />

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={NotebookPen}
            headingLevel="h3"
            title="Aqui fica o diário da viagem"
            description={
              <>
                <p>Reúne as memórias da viagem, dia a dia.</p>
                <p className="mt-3">No exemplo, as memórias não são de verdade.</p>
              </>
            }
          />
        ) : (
          <TripJournal tripId={trip.id} startDate={trip.startDate} endDate={trip.endDate} />
        )}
      </div>
    </section>
  )
}
