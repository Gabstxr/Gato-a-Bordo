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
  if (diffCents > 0) return `Recebe ${formatCents(diffCents, currency)}`
  if (diffCents < 0) return `Deve ${formatCents(-diffCents, currency)}`
  return 'Sem diferença'
}

/** Frase da diferença sob as barras, sempre dizendo que é só nas despesas. */
function diffSentence(diffCents: number, currency: string): string {
  if (diffCents > 0) return `Nas despesas, tem a receber ${formatCents(diffCents, currency)}.`
  if (diffCents < 0) return `Nas despesas, deve ${formatCents(-diffCents, currency)}.`
  return 'Nas despesas, sem diferença.'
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
      description="Só despesas. Pagamentos de acerto não entram, então pode diferir dos saldos."
      descriptionToggle
      controls={
        <ul aria-label="Legenda" className="space-y-1 text-xs text-muted-foreground">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-primary-ink" />
            Pagou: quanto a pessoa pôs do bolso
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-lagoon-ink" />
            Consumiu: a soma das partes dela
          </li>
        </ul>
      }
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
      <ul aria-label="Pagou e consumiu por pessoa" className="divide-y divide-border">
        {flows.map((flow) => (
          <li key={flow.userId} className="py-4 first:pt-0 last:pb-0">
            <p className="truncate font-serif text-lg leading-tight font-normal">
              {nameOf(flow.userId)}
            </p>
            <div className="mt-2 space-y-2 text-sm">
              <div>
                <p className="flex items-baseline justify-between gap-4">
                  <span>Pagou</span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatCents(flow.paidCents, currency)}
                  </span>
                </p>
                <div className="mt-1">
                  <BarTrack ratio={max > 0 ? flow.paidCents / max : 0} tone="primary" />
                </div>
              </div>
              <div>
                <p className="flex items-baseline justify-between gap-4">
                  <span>Consumiu</span>
                  <span className="font-mono font-medium tabular-nums">
                    {formatCents(flow.consumedCents, currency)}
                  </span>
                </p>
                <div className="mt-1">
                  <BarTrack ratio={max > 0 ? flow.consumedCents / max : 0} tone="lagoon" />
                </div>
              </div>
            </div>
            <p className={`mt-2 text-sm font-medium ${diffTone(flow.diffCents)}`}>
              {diffSentence(flow.diffCents, currency)}
            </p>
          </li>
        ))}
      </ul>
    </ChartFigure>
  )
}
