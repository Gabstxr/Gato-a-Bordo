import type { PlaceCategory } from '@/lib/google-places'

/** Ordem em que as categorias aparecem nos filtros e no formulário. */
export const PLACE_CATEGORIES = [
  'food',
  'attraction',
  'museum',
  'viewpoint',
  'nature',
  'shopping',
  'nightlife',
  'lodging',
  'other',
] as const satisfies readonly PlaceCategory[]

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  food: 'Comer e beber',
  attraction: 'Atração',
  museum: 'Museu',
  viewpoint: 'Mirante',
  nature: 'Natureza',
  shopping: 'Compras',
  nightlife: 'Vida noturna',
  lodging: 'Hospedagem',
  other: 'Outro',
}

export function isPlaceCategory(value: string): value is PlaceCategory {
  return PLACE_CATEGORIES.some((category) => category === value)
}
