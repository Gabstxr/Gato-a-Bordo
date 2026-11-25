import { useEffect, useState } from 'react'

import { amountDifference, type ExpenseFormRaw, type SplitPreview } from './expense-form-model'
import { formatCents } from '@/lib/money'
import type { TripContext } from '@/features/finance'

/** Tempo sem digitação antes de o leitor de tela anunciar o resumo. */
export const ANNOUNCE_DELAY_MS = 600

type SplitSummaryProps = {
  raw: ExpenseFormRaw
  preview: SplitPreview
  ctx: TripContext
  currency: string
  /** Conta conjunta: explicação de quem pagou (visível e anunciada junto do resumo). */
  jointNote?: string | null | undefined
}

function summaryOf(
  raw: ExpenseFormRaw,
  preview: SplitPreview,
  ctx: TripContext,
  currency: string,
): { text: string; tone: 'ok' | 'warn' } {
  if (raw.splitMode === 'by_amount') {
    const diff = amountDifference(raw, ctx)
    if (diff === null) {
      return { text: 'Informe o valor total e os valores de cada pessoa.', tone: 'ok' }
    }
    if (diff > 0) {
      return { text: `Falta ${formatCents(diff, currency)} para fechar o total.`, tone: 'warn' }
    }
    if (diff < 0) {
      return {
        text: `Sobra ${formatCents(-diff, currency)}: as partes passam do total.`,
        tone: 'warn',
      }
    }
    return { text: 'Tudo distribuído: as partes fecham com o total.', tone: 'ok' }
  }
  if (preview.kind === 'ok') {
    const count = preview.parts.length
    return {
      text: `Dividido entre ${String(count)} ${count === 1 ? 'pessoa' : 'pessoas'}.`,
      tone: 'ok',
    }
  }
  if (preview.kind === 'error') return { text: preview.message, tone: 'warn' }
  return { text: preview.hint, tone: 'ok' }
}

/**
 * Resumo da divisão: o texto visual acompanha a digitação; o anúncio para leitores de tela
 * (região `aria-live` separada) só muda depois de uma pausa, para não falar a cada tecla.
 */
export function SplitSummary({ raw, preview, ctx, currency, jointNote = null }: SplitSummaryProps) {
  const summary = summaryOf(raw, preview, ctx, currency)
  const { tone } = summary
  const text = jointNote ? `${summary.text} ${jointNote}` : summary.text
  const [announced, setAnnounced] = useState(text)

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnnounced(text)
    }, ANNOUNCE_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text])

  return (
    <>
      <p
        aria-hidden="true"
        className={
          tone === 'warn' ? 'text-sm font-medium text-foreground' : 'text-sm text-muted-foreground'
        }
      >
        {text}
      </p>
      <p role="status" aria-live="polite" className="sr-only" data-testid="split-announcement">
        Resumo da divisão. {announced}
      </p>
    </>
  )
}
