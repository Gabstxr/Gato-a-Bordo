import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  categoryBreakdown,
  type CategoryMetric,
  type ChartExpense,
} from '@/features/finance/charts'
import { formatCents } from '@/lib/money'

import { CategoryIcon } from '../category-icon'
import { BarTrack } from './bar-track'
import { ChartFigure } from './chart-figure'

type CategoryChartProps = {
  expenses: readonly ChartExpense[]
  meId: string
  currency: string
}

const OPTIONS: readonly { metric: CategoryMetric; label: string }[] = [
  { metric: 'group', label: 'Total' },
  { metric: 'mine', label: 'Minha parte' },
]

function percentText(percent: number, belowOne: boolean): string {
  return belowOne ? '<1%' : `${String(percent)}%`
}

/** Barras horizontais por categoria, do grupo todo ou só da parte do usuário. */
export function CategoryChart({ expenses, meId, currency }: CategoryChartProps) {
  const [metric, setMetric] = useState<CategoryMetric>('group')
  const rows = categoryBreakdown(expenses, meId, metric)
  const max = rows[0]?.cents ?? 0
  const total = rows.reduce((sum, row) => sum + row.cents, 0)
  const subject = metric === 'group' ? 'do total' : 'da sua parte'
  const totalLabel = metric === 'group' ? 'Total' : 'Total da sua parte'

  return (
    <ChartFigure
      title="Por categoria"
      description={
        metric === 'group'
          ? 'Quanto foi gasto em cada categoria.'
          : 'A soma das suas partes em cada categoria, não importa quem pagou.'
      }
      controls={
        <div role="group" aria-label="Ver gastos por categoria de" className="flex flex-wrap gap-2">
          {OPTIONS.map((option) => (
            <Button
              key={option.metric}
              type="button"
              variant={metric === option.metric ? 'default' : 'outline'}
              aria-pressed={metric === option.metric}
              onClick={() => {
                setMetric(option.metric)
              }}
            >
              {option.label}
            </Button>
          ))}
        </div>
      }
      tableHeaders={['Categoria', 'Valor', 'Parte']}
      tableRows={rows.map((row) => ({
        key: row.category,
        cells: [
          row.label,
          formatCents(row.cents, currency),
          percentText(row.percent, row.belowOnePercent),
        ],
      }))}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Você ainda não tem parte em nenhuma despesa.
        </p>
      ) : (
        <>
          <ul aria-label={`Gastos por categoria ${subject}`} className="space-y-3">
            {rows.map((row) => (
              <li key={row.category} className="flex items-center gap-3">
                <CategoryIcon category={row.category} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-4">
                    <span className="min-w-0 text-[0.9375rem] break-words">
                      {row.label}{' '}
                      <span className="font-mono text-xs text-muted-foreground">
                        {percentText(row.percent, row.belowOnePercent)}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-sm font-medium tabular-nums">
                      {formatCents(row.cents, currency)}
                    </span>
                  </div>
                  <div className="mt-1">
                    <BarTrack ratio={max > 0 ? row.cents / max : 0} tone="primary" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            {totalLabel}:{' '}
            <span className="font-mono text-foreground">{formatCents(total, currency)}</span>
          </p>
        </>
      )}
    </ChartFigure>
  )
}
