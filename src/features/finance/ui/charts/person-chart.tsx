import type { PersonFlow } from '@/features/finance/charts'
import type { MemberView } from '@/features/finance/data/finance-api'
import { formatCents } from '@/lib/money'

import { personName } from '../overview/people'
import { BarTrack } from './bar-track'
import { ChartFigure } from './chart-figure'

type PersonChartProps = {
  flows: readonly PersonFlow[]
  members: readonly MemberView[]
  meId: string
  currency: string
}

function diffText(diffCents: number, currency: string): string {
  if (diffCents > 0) return `tem a receber ${formatCents(diffCents, currency)}`
  if (diffCents < 0) return `deve ${formatCents(-diffCents, currency)}`
  return 'sem diferença'
}

function diffTone(diffCents: number): string {
  if (diffCents > 0) return 'text-primary-ink'
  if (diffCents < 0) return 'text-terracotta'
  return 'text-muted-foreground'
}

/** Duas barras por pessoa: quanto pagou e quanto consumiu, só nas despesas (sem acertos). */
export function PersonChart({ flows, members, meId, currency }: PersonChartProps) {
  const max = flows.reduce((value, flow) => Math.max(value, flow.paidCents, flow.consumedCents), 0)
  const nameOf = (userId: string) => personName(members, userId, meId)

  return (
    <ChartFigure
      title="Pagou × consumiu nas despesas"
      description="Só as despesas: pagamentos de acertos já feitos não entram aqui, por isso a diferença pode não bater com os saldos."
      tableHeaders={['Pessoa', 'Pagou', 'Consumiu', 'Diferença']}
      tableRows={flows.map((flow) => ({
        key: flow.userId,
        cells: [
          nameOf(flow.userId),
          formatCents(flow.paidCents, currency),
          formatCents(flow.consumedCents, currency),
          diffText(flow.diffCents, currency),
        ],
      }))}
    >
      <ul aria-label="Pagou e consumiu por pessoa" className="space-y-6">
        {flows.map((flow) => (
          <li key={flow.userId}>
            <p className="font-serif text-lg leading-tight break-words">{nameOf(flow.userId)}</p>
            <div className="mt-2 space-y-2">
              <div>
                <p className="flex items-baseline justify-between gap-4 text-sm">
                  <span>Pagou</span>
                  <span className="font-mono font-medium">
                    {formatCents(flow.paidCents, currency)}
                  </span>
                </p>
                <div className="mt-1">
                  <BarTrack ratio={max > 0 ? flow.paidCents / max : 0} tone="primary" />
                </div>
              </div>
              <div>
                <p className="flex items-baseline justify-between gap-4 text-sm">
                  <span>Consumiu</span>
                  <span className="font-mono font-medium">
                    {formatCents(flow.consumedCents, currency)}
                  </span>
                </p>
                <div className="mt-1">
                  <BarTrack ratio={max > 0 ? flow.consumedCents / max : 0} tone="lagoon" />
                </div>
              </div>
            </div>
            <p className={`mt-2 text-sm ${diffTone(flow.diffCents)}`}>
              Nas despesas, {diffText(flow.diffCents, currency)}.
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-2.5 w-4 rounded-sm bg-primary-ink" />
          Pagou: quanto a pessoa pôs do bolso
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-2.5 w-4 rounded-sm bg-lagoon-ink" />
          Consumiu: a soma das partes dela
        </span>
      </p>
    </ChartFigure>
  )
}
