import type { PlaceCategory } from '@/lib/google-places'
import type { Tables } from '@/types/database'

import { isPlaceCategory } from './place-categories'

/** Colunas lidas de `trip_places` (ordem e nomes iguais ao `PLACE_SELECT`). */
export type PlaceRow = Pick<
  Tables<'trip_places'>,
  | 'id'
  | 'trip_id'
  | 'name'
  | 'category'
  | 'address'
  | 'area'
  | 'google_place_id'
  | 'lat'
  | 'lng'
  | 'notes'
  | 'visited_at'
  | 'created_at'
>

/** Lugar no formato da interface. */
export interface PlaceView {
  id: string
  tripId: string
  name: string
  category: PlaceCategory
  address: string | null
  /** Bairro ou cidade; agrupa a lista. */
  area: string | null
  googlePlaceId: string | null
  lat: number | null
  lng: number | null
  notes: string | null
  /** ISO 8601; `null` = ainda não visitado. */
  visitedAt: string | null
  /** ISO 8601 */
  createdAt: string
}

/** Converte a linha de `trip_places` (snake_case) no modelo da interface. Função pura. */
export function mapPlaceRow(row: PlaceRow): PlaceView {
  return {
    id: row.id,
    tripId: row.trip_id,
    name: row.name,
    // O banco restringe os valores; uma categoria futura desconhecida cai em "Outro".
    category: isPlaceCategory(row.category) ? row.category : 'other',
    address: row.address,
    area: row.area,
    googlePlaceId: row.google_place_id,
    lat: row.lat,
    lng: row.lng,
    notes: row.notes,
    visitedAt: row.visited_at,
    createdAt: row.created_at,
  }
}
