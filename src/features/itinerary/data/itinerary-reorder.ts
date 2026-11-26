import { compareItems } from './itinerary-days'
import type { ItineraryItemView } from './itinerary-mapper'
import { timeToMinutes } from './itinerary-time'

export interface SavedItem {
  id: string
  /** Dia gravado. */
  day: string
  /** Início gravado (`HH:MM`) ou `null`. */
  startsAt: string | null
}

/**
 * Depois de criar ou editar, calcula a ordem do dia do item salvo. `items` é a lista de antes da
 * gravação. Só mexe na ordem quando o item é novo, trocou de dia ou mudou o início; só o título, o
 * tipo ou as notas não reordenam nada. Os outros itens mantêm a ordem atual (mesmo fora de ordem).
 *
 * Regra de encaixe, só para item com início: olhando os itens do dia na ordem atual, o item vai
 * imediatamente antes do primeiro item com horário maior que o dele (em empate, fica depois dos
 * iguais). Se nenhum for maior, fica depois do último item com horário. Se o lugar atual já está
 * entre o último com horário menor ou igual e o primeiro maior, nada se move. Itens ao redor fora
 * de ordem não são corrigidos: vale sempre o primeiro maior, em ordem. Sem outro item com horário,
 * fica onde está. Item sem início fica onde o banco o pôs (no fim, se novo ou se trocou de dia).
 * Devolve `null` quando não há o que mudar.
 */
export function planDayOrder(
  items: readonly ItineraryItemView[],
  saved: SavedItem,
): { day: string; ids: string[] } | null {
  const previous = items.find((item) => item.id === saved.id)
  const unchanged =
    previous !== undefined && previous.day === saved.day && previous.startsAt === saved.startsAt
  if (unchanged) return null

  const savedMinutes = timeToMinutes(saved.startsAt)
  if (savedMinutes === null) return null

  const sameDay = items.filter((item) => item.day === saved.day).sort(compareItems)
  const current = sameDay.some((item) => item.id === saved.id)
    ? sameDay.map((item) => item.id)
    : [...sameDay.map((item) => item.id), saved.id]

  const startById = new Map(sameDay.map((item) => [item.id, item.startsAt]))
  const others = current.filter((id) => id !== saved.id)
  const currentIndex = current.indexOf(saved.id)
  let before = others.length
  let afterLastEqualOrLess = 0
  let anyTimed = false
  for (const [index, id] of others.entries()) {
    const minutes = timeToMinutes(startById.get(id) ?? null)
    if (minutes === null) continue
    anyTimed = true
    if (minutes > savedMinutes) {
      before = index
      break
    }
    afterLastEqualOrLess = index + 1
  }
  if (!anyTimed) return null
  // O lugar atual já serve se estiver entre o último item com horário menor ou igual e o primeiro
  // com horário maior: nada se move.
  if (currentIndex >= afterLastEqualOrLess && currentIndex <= before) return null

  const ids = [...others.slice(0, before), saved.id, ...others.slice(before)]
  return { day: saved.day, ids }
}
