/** Tipos de item do roteiro (check `itinerary_items_kind_valid`). */
export const ITINERARY_KINDS = ['activity', 'meal', 'transport', 'lodging', 'other'] as const

export type ItineraryKind = (typeof ITINERARY_KINDS)[number]

export const ITINERARY_KIND_LABELS: Record<ItineraryKind, string> = {
  activity: 'Atividade',
  meal: 'Refeição',
  transport: 'Transporte',
  lodging: 'Hospedagem',
  other: 'Outro',
}

export function isItineraryKind(value: string): value is ItineraryKind {
  return ITINERARY_KINDS.some((kind) => kind === value)
}
