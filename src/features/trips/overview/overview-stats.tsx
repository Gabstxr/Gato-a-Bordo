import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { budgetUsage, type BudgetUsage } from '@/features/finance/budget'
import { formatDuration, tripDurationDays } from '@/lib/dates'
import { formatCents } from '@/lib/money'
import { cn } from '@/lib/utils'

import type { Trip } from '../types'
import type { Loadable } from './loadable'
import { formatNights, spentPerPersonCents } from './overview-data'

export interface StatsFinance {
  memberCount: number
  totalSpentCents: number
}

export interface StatsPlaces {
  visited: number
  total: number
}

type OverviewStatsProps = {
  trip: Trip
  finance: Loadable<StatsFinance>
  places: Loadable<StatsPlaces>
  /** owner ou editor: o cartão sem orçamento leva à edição da viagem. */
  canEdit: boolean
}

/** Faixa de números do topo: dias, pessoas, orçamento, gasto por pessoa e lugares. */
export function OverviewStats({ trip, finance, places, canEdit }: OverviewStatsProps) {
  const days = tripDurationDays(trip.startDate, trip.endDate)
  const { currency, budgetCents } = trip
  const hasBudget = budgetCents !== null && budgetCents > 0

  return (
    <dl
      aria-label="Números da viagem"
      className="stagger grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1"
    >
      <Stat label="Duração" value={days ? formatDuration(days) : '—'} serif>
        {days ? formatNights(days) : 'datas inválidas'}
      </Stat>

      <Stat
        label="Pessoas"
        value={loadedValue(finance, (data) =>
          data.memberCount > 0 ? String(data.memberCount) : '—',
        )}
        serif
      >
        {finance.status === 'ready' && finance.data.memberCount > 0
          ? finance.data.memberCount === 1
            ? 'só você'
            : 'na viagem'
          : null}
      </Stat>

      {hasBudget ? (
        <Stat label="Orçamento" value={formatCents(budgetCents, currency)}>
          {finance.status === 'loading' ? (
            <>
              <span className="sr-only">Carregando…</span>
              <Skeleton aria-hidden="true" className="h-4 w-20" />
            </>
          ) : finance.status === 'error' ? (
            'gasto indisponível'
          ) : (
            budgetText(budgetUsage(finance.data.totalSpentCents, budgetCents))
          )}
        </Stat>
      ) : (
        <Stat label="Orçamento" value="Sem orçamento" serif>
          {canEdit ? (
            <Link
              to="editar"
              className="-my-3 inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
            >
              Definir orçamento
            </Link>
          ) : (
            'não definido'
          )}
        </Stat>
      )}

      <Stat
        label="Gasto por pessoa"
        value={loadedValue(finance, (data) => {
          const cents = spentPerPersonCents(data.totalSpentCents, data.memberCount)
          return cents === null ? '—' : formatCents(cents, currency)
        })}
      >
        {finance.status === 'ready'
          ? `de ${formatCents(finance.data.totalSpentCents, currency)} no total`
          : null}
      </Stat>

      <Stat
        label="Lugares visitados"
        value={loadedValue(places, (data) => `${String(data.visited)}/${String(data.total)}`)}
        serif
      >
        {places.status === 'ready'
          ? `${String(places.data.total - places.data.visited)} a visitar`
          : null}
      </Stat>
    </dl>
  )
}

function budgetText(usage: BudgetUsage | null): string {
  if (usage === null) return ''
  return usage.over
    ? `${String(usage.percent)}% gasto, passou do orçamento`
    : `${String(usage.percent)}% já gasto`
}

/** Valor do cartão: o dado pronto, um esqueleto carregando ou "—" no erro. */
function loadedValue<T>(state: Loadable<T>, format: (data: T) => string): ReactNode {
  if (state.status === 'ready') return format(state.data)
  if (state.status === 'loading') {
    return (
      <>
        <span className="sr-only">Carregando…</span>
        <Skeleton aria-hidden="true" className="mt-1 h-7 w-16" />
      </>
    )
  }
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">indisponível</span>
    </>
  )
}

function Stat({
  label,
  value,
  serif = false,
  children,
}: {
  label: string
  value: ReactNode
  /** Contagens em DM Serif; dinheiro em DM Mono. */
  serif?: boolean
  children?: ReactNode
}) {
  return (
    <div className="lift min-w-0 rounded-lg border border-border bg-card px-4 py-3.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'mt-1 break-words',
          serif
            ? 'font-serif text-[1.75rem] leading-tight'
            : 'font-mono text-lg leading-snug font-medium tabular-nums',
        )}
      >
        {value}
      </dd>
      {children ? <dd className="mt-1 text-xs text-muted-foreground">{children}</dd> : null}
    </div>
  )
}
