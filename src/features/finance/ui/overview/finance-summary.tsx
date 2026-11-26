import { formatCents } from '@/lib/money'

type FinanceSummaryProps = {
  totalSpentCents: number
  budgetCents: number | null
  currency: string
  /** Soma das partes devidas do usuário; omitido não mostra a linha. */
  myCostCents?: number | undefined
}

/** Quanto já foi gasto e, havendo orçamento, quanto sobra (ou quanto passou). */
export function FinanceSummary({
  totalSpentCents,
  budgetCents,
  currency,
  myCostCents,
}: FinanceSummaryProps) {
  const hasBudget = budgetCents !== null && budgetCents > 0
  const over = hasBudget && totalSpentCents > budgetCents
  const percent = hasBudget ? Math.min(100, Math.floor((totalSpentCents / budgetCents) * 100)) : 0

  return (
    <section aria-labelledby="finance-summary-title">
      <h3 id="finance-summary-title" className="eyebrow">
        Resumo
      </h3>
      <p className="mt-3 font-serif text-4xl leading-tight font-normal sm:text-5xl">
        {formatCents(totalSpentCents, currency)}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">gastos até agora pelo grupo</p>
      {myCostCents === undefined ? null : (
        <p className="mt-4 text-[0.9375rem]">
          Seu custo na viagem:{' '}
          <strong className="font-medium">{formatCents(myCostCents, currency)}</strong>
          <span className="block text-xs text-muted-foreground">
            A soma das suas partes, não importa quem pagou.
          </span>
        </p>
      )}

      {hasBudget ? (
        <div className="mt-6 max-w-md">
          <div
            role="progressbar"
            aria-label="Orçamento usado"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${String(percent)}% do orçamento`}
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            <div
              className={over ? 'h-full bg-terracotta' : 'h-full bg-primary'}
              style={{ width: `${String(percent)}%` }}
            />
          </div>
          <p className="mt-3 text-[0.9375rem] leading-relaxed">
            {over ? (
              <span className="text-terracotta">
                Passou {formatCents(totalSpentCents - budgetCents, currency)} do orçamento de{' '}
                {formatCents(budgetCents, currency)}.
              </span>
            ) : (
              <>
                {percent}% do orçamento de {formatCents(budgetCents, currency)} usado; restam{' '}
                <strong className="font-medium">
                  {formatCents(budgetCents - totalSpentCents, currency)}
                </strong>
                .
              </>
            )}
          </p>
        </div>
      ) : (
        <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
          Esta viagem não tem orçamento definido.
        </p>
      )}
    </section>
  )
}
