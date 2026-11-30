import { budgetUsage } from '@/features/finance/budget'
import type { SettlementView } from '@/features/finance/data/finance-api'
import { conflictingIds } from '@/features/itinerary/data/itinerary-conflicts'
import { groupItinerary, type DayGroup } from '@/features/itinerary/data/itinerary-days'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import { daysBetween, formatDateRange, tripDurationDays } from '@/lib/dates'

import type { Trip } from '../types'

/**
 * Regras puras do painel da Visão geral. Tudo sai de dados que o app já carrega (viagem, roteiro,
 * lugares e o snapshot financeiro); dinheiro em centavos inteiros.
 */

// ---------------------------------------------------------------------------------------------
// Selo de tempo
// ---------------------------------------------------------------------------------------------

/**
 * "Faltam 12 dias · 1 – 10 de jul. de 2027" antes da viagem, "Dia 3 de 10" durante e
 * "Viagem encerrada" depois. `null` se as datas forem inválidas. `today` em `YYYY-MM-DD`.
 */
export function tripTimeBadge(
  trip: Pick<Trip, 'startDate' | 'endDate'>,
  today: string,
): string | null {
  const untilStart = daysBetween(today, trip.startDate)
  const untilEnd = daysBetween(today, trip.endDate)
  const total = tripDurationDays(trip.startDate, trip.endDate)
  if (untilStart === null || untilEnd === null || total === null) return null
  if (untilStart > 0) {
    const count = untilStart === 1 ? 'Falta 1 dia' : `Faltam ${String(untilStart)} dias`
    return `${count} · ${formatDateRange(trip.startDate, trip.endDate)}`
  }
  if (untilEnd >= 0) return `Dia ${String(1 - untilStart)} de ${String(total)}`
  return 'Viagem encerrada'
}

/** "1 noite", "9 noites"; viagem de um dia não tem noite. */
export function formatNights(days: number): string {
  const nights = Math.max(0, days - 1)
  if (nights === 0) return 'sem pernoite'
  return nights === 1 ? '1 noite' : `${String(nights)} noites`
}

// ---------------------------------------------------------------------------------------------
// Dinheiro
// ---------------------------------------------------------------------------------------------

/** Gasto médio por pessoa em centavos inteiros (arredondado); `null` sem membros. */
export function spentPerPersonCents(totalSpentCents: number, memberCount: number): number | null {
  if (memberCount <= 0) return null
  return Math.round(totalSpentCents / memberCount)
}

// ---------------------------------------------------------------------------------------------
// Roteiro
// ---------------------------------------------------------------------------------------------

export interface DaySummary {
  day: string
  number: number
  /** Os primeiros itens do dia, na ordem do roteiro. */
  items: ItineraryItemView[]
  /** Itens do dia que não couberam no resumo. */
  moreItems: number
  /** Algum horário do dia se sobrepõe a outro (mesma regra do Roteiro). */
  hasConflict: boolean
}

export interface ItineraryOverview {
  /** Os dias em destaque: os primeiros da viagem ou, durante ela, hoje e amanhã. */
  days: DaySummary[]
  /** Dias da viagem que não couberam no resumo. */
  moreDays: number
  /** Todos os dias da viagem, com todos os itens (para a dica). */
  allDays: DayGroup[]
}

export const OVERVIEW_DAY_LIMIT = 2
export const OVERVIEW_ITEMS_PER_DAY = 2

/**
 * Resumo do roteiro por dia; itens fora das datas da viagem ficam de fora. Antes e depois da
 * viagem mostra os primeiros dias; durante, a partir de hoje (no último dia, o anterior e hoje,
 * para manter a quantidade). `today` em `YYYY-MM-DD`.
 */
export function summarizeItinerary(
  items: readonly ItineraryItemView[],
  start: string,
  end: string,
  today: string,
): ItineraryOverview {
  const { days } = groupItinerary(items, start, end)
  const todayIndex = days.findIndex((group) => group.day === today)
  const first =
    todayIndex < 0 ? 0 : Math.max(0, Math.min(todayIndex, days.length - OVERVIEW_DAY_LIMIT))
  const shown = days.slice(first, first + OVERVIEW_DAY_LIMIT)
  const summaries = shown.map((group): DaySummary => ({
    day: group.day,
    // `groupItinerary` numera todos os dias da viagem; o 0 nunca acontece.
    number: group.number ?? 0,
    items: group.items.slice(0, OVERVIEW_ITEMS_PER_DAY),
    moreItems: Math.max(0, group.items.length - OVERVIEW_ITEMS_PER_DAY),
    hasConflict: conflictingIds(group.items).size > 0,
  }))
  return { days: summaries, moreDays: days.length - shown.length, allDays: days }
}

// ---------------------------------------------------------------------------------------------
// Dica
// ---------------------------------------------------------------------------------------------

export type OverviewTip =
  | {
      kind: 'empty-day'
      /** O primeiro dia vazio (o botão leva a ele). */
      day: string
      number: number
      /** Quantos dias, de hoje em diante, estão sem nada planejado. */
      count: number
    }
  | { kind: 'pending'; count: number; awaitingMe: number }
  | { kind: 'budget'; percent: number; over: boolean }

/**
 * Entradas da dica. `undefined` = ainda carregando (a dica espera, para não trocar de assunto
 * depois de aparecer); `null` = indisponível (erro ou sem dado), a regra é pulada.
 */
export interface TipInput {
  today: string
  days: readonly DayGroup[] | null | undefined
  pending: readonly SettlementView[] | null | undefined
  meId: string
  /** owner ou editor: só quem edita recebe a dica de planejar um dia vazio. */
  canEdit: boolean
  totalSpentCents: number | null | undefined
  budgetCents: number | null
}

/**
 * Uma dica só, nesta prioridade: um dia de hoje em diante sem nada planejado, pagamentos
 * aguardando confirmação, orçamento acima de 90%. `null` = nenhuma (ou ainda carregando).
 */
export function pickOverviewTip(input: TipInput): OverviewTip | null {
  if (input.days === undefined) return null
  const emptyDays = input.canEdit
    ? (input.days?.filter((group) => group.items.length === 0 && group.day >= input.today) ?? [])
    : []
  const [first] = emptyDays
  if (first && first.number !== null) {
    return { kind: 'empty-day', day: first.day, number: first.number, count: emptyDays.length }
  }

  if (input.pending === undefined) return null
  if (input.pending && input.pending.length > 0) {
    return {
      kind: 'pending',
      count: input.pending.length,
      awaitingMe: input.pending.filter((settlement) => settlement.toUserId === input.meId).length,
    }
  }

  if (input.totalSpentCents === undefined) return null
  const { budgetCents, totalSpentCents } = input
  // "Acima de 90%": gasto × 10 > orçamento × 9, em inteiros (sem arredondar o percentual).
  if (
    totalSpentCents !== null &&
    budgetCents !== null &&
    budgetCents > 0 &&
    totalSpentCents * 10 > budgetCents * 9
  ) {
    const usage = budgetUsage(totalSpentCents, budgetCents)
    return { kind: 'budget', percent: usage?.percent ?? 0, over: usage?.over ?? false }
  }
  return null
}
