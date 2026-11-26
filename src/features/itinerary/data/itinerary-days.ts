import { parseDateOnly, toDateOnly, tripDurationDays } from '@/lib/dates'

import type { ItineraryItemView } from './itinerary-mapper'

/** Um dia da viagem (`number` conta a partir de 1). */
export interface TripDay {
  day: string
  number: number
}

export interface DayGroup {
  day: string
  /** Número do dia na viagem; `null` para dias fora das datas. */
  number: number | null
  items: ItineraryItemView[]
}

export interface GroupedItinerary {
  /** Um grupo por dia da viagem, de `start_date` a `end_date`, incluindo dias vazios. */
  days: DayGroup[]
  /** Itens cujo dia ficou fora das datas atuais da viagem, agrupados por dia (ordem crescente). */
  outside: DayGroup[]
}

/** Dias de `start` a `end` (inclusive). Vazio se alguma data for inválida ou o fim vier antes. */
export function buildTripDays(start: string, end: string): TripDay[] {
  const startDate = parseDateOnly(start)
  const total = tripDurationDays(start, end)
  if (!startDate || total === null) return []
  const days: TripDay[] = []
  for (let index = 0; index < total; index += 1) {
    // Construir por (ano, mês, dia + i) evita problemas de horário de verão.
    const date = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + index,
    )
    days.push({ day: toDateOnly(date), number: index + 1 })
  }
  return days
}

/** Ordem de exibição dentro do dia: `position`, depois `created_at`, depois `id`. */
export function compareItems(a: ItineraryItemView, b: ItineraryItemView): number {
  if (a.position !== b.position) return a.position - b.position
  const byCreated = Date.parse(a.createdAt) - Date.parse(b.createdAt)
  if (byCreated !== 0 && !Number.isNaN(byCreated)) return byCreated
  if (a.id < b.id) return -1
  return a.id > b.id ? 1 : 0
}

/** Agrupa os itens por dia da viagem; o que não cabe nas datas vai para `outside`. */
export function groupItinerary(
  items: readonly ItineraryItemView[],
  start: string,
  end: string,
): GroupedItinerary {
  const byDay = new Map<string, ItineraryItemView[]>()
  for (const item of items) {
    const list = byDay.get(item.day)
    if (list) list.push(item)
    else byDay.set(item.day, [item])
  }
  for (const list of byDay.values()) list.sort(compareItems)

  const tripDays = buildTripDays(start, end)
  const inTrip = new Set(tripDays.map((entry) => entry.day))
  const days = tripDays.map((entry): DayGroup => ({
    day: entry.day,
    number: entry.number,
    items: byDay.get(entry.day) ?? [],
  }))
  const outside = [...byDay.entries()]
    .filter(([day]) => !inTrip.has(day))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([day, list]): DayGroup => ({ day, number: null, items: list }))
  return { days, outside }
}

export type MoveDirection = 'up' | 'down'

/**
 * Nova ordem dos ids do dia depois de mover `id` uma posição. `null` se o id não está na lista
 * ou já está na ponta daquele lado.
 */
export function moveItemIds(
  ids: readonly string[],
  id: string,
  direction: MoveDirection,
): string[] | null {
  const from = ids.indexOf(id)
  if (from === -1) return null
  const to = direction === 'up' ? from - 1 : from + 1
  if (to < 0 || to >= ids.length) return null
  const next = [...ids]
  const moved = next[from]
  const other = next[to]
  if (moved === undefined || other === undefined) return null
  next[from] = other
  next[to] = moved
  return next
}

// ---------------------------------------------------------------------------------------------
// Horas e datas para exibição
// ---------------------------------------------------------------------------------------------

/** O fim é menor que o início: o item termina no dia seguinte. Compara `HH:MM`. */
export function endsNextDay(startsAt: string | null, endsAt: string | null): boolean {
  return startsAt !== null && endsAt !== null && endsAt < startsAt
}

/** `HH:MM` do início e do fim, ou `null` sem início. */
export interface TimeLabel {
  text: string
  /** Termina no dia seguinte. */
  nextDay: boolean
}

/** Ex.: `{ text: '22:00 – 06:00', nextDay: true }`. Sem início: "Sem horário". */
export function formatTimeLabel(startsAt: string | null, endsAt: string | null): TimeLabel {
  if (startsAt === null) return { text: 'Sem horário', nextDay: false }
  if (endsAt === null) return { text: startsAt, nextDay: false }
  return { text: `${startsAt} – ${endsAt}`, nextDay: endsNextDay(startsAt, endsAt) }
}

const shortDayFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

const shortDayWithYearFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** Ex.: "Dia 1 · sex., 16 de nov." (sem número: só a data, com o ano). */
export function formatDayHeading(day: string, number: number | null): string {
  const date = parseDateOnly(day)
  if (!date) return day
  return number === null
    ? shortDayWithYearFormatter.format(date)
    : `Dia ${String(number)} · ${shortDayFormatter.format(date)}`
}

/** Ex.: "Dia 1 · 16/11" (rótulo das opções do formulário). */
export function formatDayOption(day: string, number: number): string {
  const [, month, dayOfMonth] = day.split('-')
  return `Dia ${String(number)} · ${dayOfMonth ?? ''}/${month ?? ''}`
}

/** Ex.: "16/11/2026" (dias fora das datas, onde não há número). */
export function formatDayNumeric(day: string): string {
  const [year, month, dayOfMonth] = day.split('-')
  return `${dayOfMonth ?? ''}/${month ?? ''}/${year ?? ''}`
}
