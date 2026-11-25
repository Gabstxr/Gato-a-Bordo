import { Wallet } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { TripFinance } from '@/features/finance/ui/overview/trip-finance'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Aba "Financeiro": gastos, saldos, sugestões de acerto, pagamentos e núcleos. */
export function TripFinancePage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Financeiro · ${trip.title}`)

  return (
    <section aria-labelledby="finance-title" className="max-w-3xl">
      <p className="eyebrow">Financeiro</p>
      <h2 id="finance-title" className="mt-3 text-[2.5rem] leading-tight font-light sm:text-5xl">
        Quanto custou, quem deve
      </h2>
      <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
        Despesas do grupo, saldos e pagamentos, sem planilha.
      </p>

      <div className="mt-10">
        {isExample ? (
          <EmptyState
            icon={Wallet}
            headingLevel="h3"
            title="Aqui ficam as contas da viagem"
            description={
              <>
                <p>
                  Numa viagem sua, esta página mostra o total gasto, quanto do orçamento foi usado,
                  quem tem a receber e quem deve, e sugere quem paga quem.
                </p>
                <p className="mt-3">
                  Dono e editores registram despesas e pagamentos e organizam casais e famílias. A
                  pré-visualização não tem valores de verdade.
                </p>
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
