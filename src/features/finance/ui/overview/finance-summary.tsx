import { Coins, Wallet, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { budgetUsage } from '@/features/finance/budget'
import { formatCents } from '@/lib/money'
import { cn } from '@/lib/utils'

type FinanceSummaryProps = {
  totalSpentCents: number
  budgetCents: number | null
  currency: string
  /** Soma das partes devidas do usuário; omitido não mostra a linha. */
  myCostCents?: number | undefined
}

function Stat({
  icon: Icon,
  label,
  tone = 'text-primary-ink',
  children,
}: {
  icon: LucideIcon
  label: string
  tone?: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink"
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`font-mono text-[0.9375rem] font-medium tabular-nums ${tone}`}>{children}</p>
      </div>
    </div>
  )
}

/** Quanto já foi gasto e, havendo orçamento, quanto sobra (ou quanto passou). */
export function FinanceSummary({
  totalSpentCents,
  budgetCents,
  currency,
  myCostCents,
}: FinanceSummaryProps) {
  const usage = budgetUsage(totalSpentCents, budgetCents)
  const hasBudget = usage !== null && budgetCents !== null
  const over = usage?.over ?? false
  const usedPercent = usage?.percent ?? 0
  const percent = Math.min(100, usedPercent)

  return (
    <section aria-labelledby="finance-summary-title">
      <h3 id="finance-summary-title" className="text-2xl leading-tight font-normal">
        Resumo da viagem
      </h3>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <p className="font-serif text-4xl leading-tight font-normal sm:text-5xl">
            {formatCents(totalSpentCents, currency)}
          </p>
          <p className="text-sm text-muted-foreground">gastos até agora</p>
        </div>
        {hasBudget ? (
          <p className="font-mono text-sm text-muted-foreground">
            <span
              className={`text-lg font-medium tabular-nums ${over ? 'text-terracotta' : 'text-primary-ink'}`}
            >
              {usedPercent}%
            </span>{' '}
            usado
          </p>
        ) : null}
      </div>

      {hasBudget ? (
        <>
          <div
            role="progressbar"
            aria-label="Orçamento usado"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${String(usedPercent)}% do orçamento`}
            className="mt-3 h-2.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={cn(
                'h-full origin-left animate-grow-x',
                over ? 'bg-terracotta' : 'bg-primary',
              )}
              style={{ width: `${String(percent)}%` }}
            />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 divide-x divide-border">
            <Stat icon={Coins} label="Orçamento">
              {formatCents(budgetCents, currency)}
            </Stat>
            <div className="pl-4">
              {over ? (
                <Stat icon={Wallet} label="Passou do orçamento" tone="text-terracotta">
                  {formatCents(totalSpentCents - budgetCents, currency)}
                </Stat>
              ) : (
                <Stat icon={Wallet} label="Restam">
                  {formatCents(budgetCents - totalSpentCents, currency)}
                </Stat>
              )}
            </div>
          </div>
        </>
      ) : (
        <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
          Esta viagem não tem orçamento definido.
        </p>
      )}

      {myCostCents === undefined ? null : (
        <p className="mt-4 text-[0.9375rem]">
          Seu custo na viagem:{' '}
          <strong className="font-medium">{formatCents(myCostCents, currency)}</strong>
          <span className="block text-xs text-muted-foreground">
            A soma das suas partes, não importa quem pagou.
          </span>
        </p>
      )}
    </section>
  )
}
