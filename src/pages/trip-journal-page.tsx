import { NotebookPen } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripJournal } from '@/features/journal/ui/trip-journal'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Diário": as memórias do grupo, com texto e fotos. */
export function TripJournalPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Diário · ${trip.title}`)

  return (
    <section aria-labelledby="journal-title" className="max-w-3xl">
      <p className="eyebrow">Diário</p>
      <h2 id="journal-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        O que não vamos esquecer
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Memórias e fotografias escritas pelo caminho, para reler depois.
      </p>

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={NotebookPen}
            headingLevel="h3"
            title="Aqui fica o diário da viagem"
            description={
              <>
                <p>
                  Numa viagem sua, esta página reúne as memórias do grupo, dia a dia, com texto e
                  fotos, como um caderno.
                </p>
                <p className="mt-3">
                  Qualquer pessoa da viagem escreve e lê; cada um edita só as próprias entradas. A
                  pré-visualização não tem entradas de verdade.
                </p>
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
