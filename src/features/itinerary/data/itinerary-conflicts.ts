import { timeToMinutes } from './itinerary-time'

const MINUTES_PER_DAY = 24 * 60

/** O que a checagem de conflito precisa de um item do roteiro. */
export interface TimedItem {
  id: string
  title: string
  /** `YYYY-MM-DD` */
  day: string
  /** `HH:MM` ou `null`. */
  startsAt: string | null
  /** `HH:MM` ou `null`; menor que o início = termina no dia seguinte. */
  endsAt: string | null
}

/** Intervalo em minutos do dia `[início, fim)`. Sem fim, vale só o minuto do início. */
function interval(item: Pick<TimedItem, 'startsAt' | 'endsAt'>): [number, number] | null {
  const start = timeToMinutes(item.startsAt)
  if (start === null) return null
  const end = timeToMinutes(item.endsAt)
  if (end === null || end === start) return [start, start + 1]
  return [start, end > start ? end : end + MINUTES_PER_DAY]
}

/**
 * Itens do mesmo dia cujo horário se sobrepõe ao de `candidate` (o próprio item fica de fora,
 * pelo id). Encostar não conta: 09:00–10:00 e 10:00–11:00 não conflitam. Itens sem horário nunca
 * conflitam. Em ordem de início.
 */
export function findTimeConflicts(
  candidate: Omit<TimedItem, 'title' | 'id'> & { id: string | null },
  items: readonly TimedItem[],
): TimedItem[] {
  const own = interval(candidate)
  if (!own) return []
  const [start, end] = own
  return items
    .filter((item) => item.id !== candidate.id && item.day === candidate.day)
    .filter((item) => {
      const other = interval(item)
      return other !== null && start < other[1] && other[0] < end
    })
    .toSorted((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))
}

/** Ids dos itens que conflitam com algum outro (para marcar na lista). */
export function conflictingIds(items: readonly TimedItem[]): Set<string> {
  const ids = new Set<string>()
  for (const item of items) {
    if (findTimeConflicts(item, items).length > 0) ids.add(item.id)
  }
  return ids
}
