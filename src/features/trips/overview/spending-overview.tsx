import { categoryBreakdown, type ChartExpense } from '@/features/finance/charts'
import { BarTrack } from '@/features/finance/ui/charts/bar-track'
import { formatCents } from '@/lib/money'

import type { Loadable } from './loadable'
import { OverviewPanel } from './overview-panel'

type SpendingOverviewProps = {
  state: Loadable<readonly ChartExpense[]>
  meId: string
  currency: string
}

/** "Gastos por categoria": barras horizontais do total do grupo, da maior para a menor. */
export function SpendingOverview({ state, meId, currency }: SpendingOverviewProps) {
  return (
    <OverviewPanel
      id="overview-spending"
      title="Gastos por categoria"
      state={state}
      loadingLabel="os gastos"
      errorTitle="Não conseguimos carregar os gastos"
      link={{ to: 'financeiro', label: 'Ver o Financeiro' }}
    >
      {(expenses) => {
        const rows = categoryBreakdown(expenses, meId, 'group')
        if (rows.length === 0) {
          return <p className="text-sm text-muted-foreground">Nenhuma despesa registrada ainda.</p>
        }
        const max = rows[0]?.cents ?? 0
        const total = rows.reduce((sum, row) => sum + row.cents, 0)
        return (
          <>
            <ul aria-label="Gastos por categoria" className="space-y-3">
              {rows.map((row) => (
                <li key={row.category}>
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="min-w-0 text-[0.9375rem] break-words">{row.label}</span>
                    <span className="shrink-0 font-mono text-sm font-medium tabular-nums">
                      {formatCents(row.cents, currency)}
                    </span>
                  </div>
                  <div className="mt-1">
                    <BarTrack ratio={max > 0 ? row.cents / max : 0} tone="primary" />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-baseline justify-between gap-4 border-t border-border pt-3 text-sm">
              <span className="text-muted-foreground">Gasto até agora</span>
              <span className="font-mono font-medium tabular-nums">
                {formatCents(total, currency)}
              </span>
            </p>
          </>
        )
      }}
    </OverviewPanel>
  )
}
