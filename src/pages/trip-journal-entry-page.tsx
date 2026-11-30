import { ArrowLeft, NotebookPen } from 'lucide-react'
import { Link, useParams } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { JournalEntryDetail } from '@/features/journal/ui/journal-entry-detail'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Uma memória do diário: `/viagens/:tripId/diario/:entryId`. */
export function TripJournalEntryPage() {
  const { trip, isExample } = useTripOutlet()
  const { entryId } = useParams()
  useDocumentTitle(`Memória · ${trip.title}`)

  return (
    <section aria-label="Memória do diário">
      <Button asChild variant="ghost" className="-ml-3">
        <Link to={`/viagens/${trip.id}/diario`}>
          <ArrowLeft aria-hidden="true" />
          Diário
        </Link>
      </Button>
      <div className="mt-6">
        {isExample ? (
          <EmptyState
            icon={NotebookPen}
            headingLevel="h2"
            title="Aqui fica uma memória"
            description={<p>Cada memória tem a página dela, com o texto inteiro e as fotos.</p>}
          />
        ) : (
          <JournalEntryDetail
            tripId={trip.id}
            startDate={trip.startDate}
            endDate={trip.endDate}
            entryId={entryId ?? ''}
          />
        )}
      </div>
    </section>
  )
}
