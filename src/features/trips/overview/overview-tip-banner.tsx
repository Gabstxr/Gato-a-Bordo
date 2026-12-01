import { Lightbulb } from 'lucide-react'
import { Link, type To } from 'react-router'

import { Button } from '@/components/ui/button'
import { formatDayHeading } from '@/features/itinerary/data/itinerary-days'

import type { OverviewTip } from './overview-data'

type TipView = { text: string; action: string; to: To }

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many
}

/** Fecha a frase com ponto, sem dobrar o de uma abreviação no fim ("12 de dez."). */
function endSentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`
}

function describeTip(tip: OverviewTip): TipView {
  switch (tip.kind) {
    case 'empty-day':
      return {
        text:
          tip.count === 1
            ? `${formatDayHeading(tip.day, tip.number)} ainda não tem nada planejado.`
            : endSentence(
                `${String(tip.count)} dias ainda não têm nada planejado, a começar pelo ${formatDayHeading(tip.day, tip.number)}`,
              ),
        action: 'Planejar no roteiro',
        to: { pathname: 'roteiro', hash: `dia-${tip.day}` },
      }
    case 'pending': {
      const what = `${String(tip.count)} ${plural(tip.count, 'pagamento aguarda', 'pagamentos aguardam')} confirmação`
      return {
        text:
          tip.awaitingMe > 0
            ? `${what}; ${String(tip.awaitingMe)} ${plural(tip.awaitingMe, 'depende', 'dependem')} de você.`
            : `${what}.`,
        action: 'Ver pagamentos',
        to: 'financeiro',
      }
    }
    case 'budget':
      return {
        text: tip.over
          ? `Os gastos passaram do orçamento (${String(tip.percent)}%).`
          : tip.percent > 90
            ? `Vocês já usaram ${String(tip.percent)}% do orçamento.`
            : 'Vocês já usaram mais de 90% do orçamento.',
        action: 'Ver gastos',
        to: 'financeiro',
      }
  }
}

/** Faixa com a dica do momento e um botão para a tela certa. */
export function OverviewTipBanner({ tip }: { tip: OverviewTip }) {
  const view = describeTip(tip)
  return (
    <aside
      aria-labelledby="overview-tip-title"
      className="flex flex-col gap-4 rounded-lg bg-primary-soft px-5 py-4 text-primary-ink sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3">
        <Lightbulb aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0">
          <h3 id="overview-tip-title" className="font-sans text-sm font-medium">
            Dica
          </h3>
          <p className="text-[0.9375rem]">{view.text}</p>
        </div>
      </div>
      <Button asChild className="self-start sm:self-auto">
        <Link to={view.to}>{view.action}</Link>
      </Button>
    </aside>
  )
}
