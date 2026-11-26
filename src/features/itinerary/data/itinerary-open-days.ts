import type { DayGroup } from './itinerary-days'

const STORAGE_PREFIX = 'tripbook-roteiro-dias:'

function storageKey(tripId: string): string {
  return `${STORAGE_PREFIX}${tripId}`
}

/**
 * Dias abertos quando a pessoa ainda não escolheu nada: o dia de hoje se a viagem está em
 * andamento (hoje cai num dos dias da viagem); senão, o primeiro dia que tem itens.
 */
export function defaultOpenDays(days: readonly DayGroup[], today: string): string[] {
  if (days.some((group) => group.day === today)) return [today]
  const first = days.find((group) => group.items.length > 0)
  return first ? [first.day] : []
}

/**
 * Dias abertos lembrados nesta sessão para a viagem; `null` se não há nada guardado (ou o
 * armazenamento está indisponível ou corrompido), caso em que vale o padrão.
 */
export function readOpenDays(tripId: string): string[] | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey(tripId))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return parsed.filter((value): value is string => typeof value === 'string')
  } catch {
    return null
  }
}

/** Guarda os dias abertos; falha em silêncio (modo privado, cota), pois é só conforto. */
export function writeOpenDays(tripId: string, days: readonly string[]): void {
  try {
    window.sessionStorage.setItem(storageKey(tripId), JSON.stringify(days))
  } catch {
    // Sem armazenamento: os dias voltam ao padrão na próxima visita.
  }
}
