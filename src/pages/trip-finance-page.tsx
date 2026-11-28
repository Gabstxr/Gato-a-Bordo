import { Wallet } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripFinance } from '@/features/finance/ui/overview/trip-finance'
import { TripTabHeader } from '@/features/trips/trip-tab-header'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Financeiro": gastos, saldos, sugestões de acerto, pagamentos e núcleos. */
export function TripFinancePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Financeiro · ${trip.title}`)

  return (
    <section aria-labelledby="finance-title">
      <TripTabHeader
        id="finance-title"
        eyebrow="Financeiro"
        title="Quanto custou, quem deve"
        subtitle="Despesas do grupo, saldos e pagamentos, sem planilha."
        illustration="gato-dormindo-mala"
      />

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Wallet}
            headingLevel="h3"
            title="Aqui ficam as contas da viagem"
            description={
              <>
                <p>Mostra quanto foi gasto, quem deve e quem recebe.</p>
                <p className="mt-3">No exemplo, os valores não são de verdade.</p>
              </>
            }
          />
        ) : (
          <TripFinance trip={trip} />
        )}
      </div>
    </section>
  )
}
