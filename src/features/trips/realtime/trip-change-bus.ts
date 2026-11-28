/** Tabelas que o backend anuncia no canal da viagem (campo `table` do payload). */
export const TRIP_TABLES = {
  trips: ['trips', 'trip_members'],
  members: ['trip_members'],
  households: ['trip_households', 'trip_members'],
  finance: ['expenses', 'expense_splits', 'settlements', 'trip_households', 'trip_members'],
  places: ['trip_places', 'trip_members'],
  itinerary: ['itinerary_items', 'trip_places', 'trip_members'],
  journal: ['journal_entries', 'trip_members'],
  journalEntry: ['journal_entries'],
} as const satisfies Record<string, readonly string[]>

type Subscription = {
  tables: ReadonlySet<string>
  run: () => void
}

const subscriptions = new Map<string, Set<Subscription>>()

/** Espera sem mudanças antes de recarregar (junta rajadas, como reordenar o roteiro). */
export const COALESCE_MS = 400
/** Teto de espera: uma rajada longa não adia a recarga para sempre. */
export const COALESCE_MAX_MS = 2000

/**
 * Chama `callback` (já coalescido) quando uma das `tables` da viagem mudar, ou quando o canal
 * pedir uma recarga geral (reconexão, aba de volta). Devolve o cancelamento, que também
 * descarta uma chamada pendente.
 */
export function subscribeTripTables(
  rawTripId: string,
  tables: readonly string[],
  callback: () => void,
): () => void {
  const tripId = rawTripId.toLowerCase()
  let timer: ReturnType<typeof setTimeout> | null = null
  let firstAt = 0
  const clear = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }
  const fire = () => {
    clear()
    callback()
  }
  const subscription: Subscription = {
    tables: new Set(tables),
    run: () => {
      const now = Date.now()
      if (timer === null) firstAt = now
      else clearTimeout(timer)
      const wait = Math.max(0, Math.min(COALESCE_MS, firstAt + COALESCE_MAX_MS - now))
      timer = setTimeout(fire, wait)
    },
  }
  let group = subscriptions.get(tripId)
  if (!group) {
    group = new Set()
    subscriptions.set(tripId, group)
  }
  group.add(subscription)
  return () => {
    clear()
    const current = subscriptions.get(tripId)
    current?.delete(subscription)
    if (current?.size === 0) subscriptions.delete(tripId)
  }
}

/** Anuncia uma mudança na tabela (ou em tudo, com `null`) para quem escuta a viagem. */
export function emitTripChange(tripId: string, table: string | null): void {
  const group = subscriptions.get(tripId.toLowerCase())
  if (!group) return
  for (const subscription of group) {
    if (table === null || subscription.tables.has(table)) {
      subscription.run()
    }
  }
}
