import { parseDateOnly, tripDurationDays } from '@/lib/dates'

import type { JournalEntryView } from './journal-mapper'

export type JournalAuthorFilter = 'all' | 'mine'

export interface JournalDayGroup {
  day: string
  /** Número do dia na viagem ("Dia N"); `null` para dias fora das datas. */
  number: number | null
  /** Em ordem de escrita (mais antiga primeiro), como se lê um caderno. */
  entries: JournalEntryView[]
}

/** Número do dia na viagem (1 = início), ou `null` se o dia estiver fora das datas ou inválido. */
export function tripDayNumber(day: string, start: string, end: string): number | null {
  if (parseDateOnly(day) === null || day < start || day > end) return null
  return tripDurationDays(start, day)
}

/** `mine` deixa só as entradas escritas por `userId`. */
export function filterJournal(
  entries: readonly JournalEntryView[],
  filter: JournalAuthorFilter,
  userId: string,
): JournalEntryView[] {
  return filter === 'mine' ? entries.filter((entry) => entry.createdBy === userId) : [...entries]
}

function compareText(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

/** Ordem dentro do dia: `created_at` crescente e `id` como desempate. */
export function compareEntriesInDay(a: JournalEntryView, b: JournalEntryView): number {
  const byCreated = Date.parse(a.createdAt) - Date.parse(b.createdAt)
  if (byCreated !== 0 && !Number.isNaN(byCreated)) return byCreated
  return compareText(a.id, b.id)
}

/** Agrupa por dia, em ordem de data (Dia 1 primeiro); dentro do dia, na ordem em que foram escritas. */
export function groupJournalByDay(
  entries: readonly JournalEntryView[],
  start: string,
  end: string,
): JournalDayGroup[] {
  const byDay = new Map<string, JournalEntryView[]>()
  for (const entry of entries) {
    const list = byDay.get(entry.day)
    if (list) list.push(entry)
    else byDay.set(entry.day, [entry])
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => compareText(a, b))
    .map(([day, list]) => ({
      day,
      number: tripDayNumber(day, start, end),
      entries: [...list].sort(compareEntriesInDay),
    }))
}

/** Nome do autor: membro atual, quem saiu da viagem ou conta apagada. */
export function authorNameOf(entry: JournalEntryView, names: ReadonlyMap<string, string>): string {
  if (entry.createdBy === null) return 'Conta apagada'
  return names.get(entry.createdBy) ?? 'Ex-integrante'
}

/** Nome da memória: o título ou, sem ele, de quem é. */
export function journalEntryLabel(entry: JournalEntryView, authorName: string): string {
  return entry.title ?? `Memória de ${authorName}`
}
