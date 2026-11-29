import type { Tables } from '@/types/database'

import { isItineraryKind, type ItineraryKind } from './itinerary-kinds'

/** Colunas lidas de `itinerary_items` (iguais ao `ITINERARY_SELECT`). */
export type ItineraryRow = Pick<
  Tables<'itinerary_items'>,
  | 'id'
  | 'trip_id'
  | 'day'
  | 'starts_at_time'
  | 'ends_at_time'
  | 'title'
  | 'kind'
  | 'kind_label'
  | 'place_id'
  | 'location_text'
  | 'booking_ref'
  | 'notes'
  | 'position'
  | 'created_at'
>

/** Item do roteiro no formato da interface. */
export interface ItineraryItemView {
  id: string
  tripId: string
  /** `YYYY-MM-DD` (coluna `date`, sem fuso). */
  day: string
  /** `HH:MM` ou `null`. */
  startsAt: string | null
  /** `HH:MM` ou `null`; menor que o início = termina no dia seguinte. */
  endsAt: string | null
  title: string
  kind: ItineraryKind
  /** Nome de tipo escolhido pelo grupo (só com `kind = 'other'`); `null` = o tipo fixo. */
  kindLabel: string | null
  placeId: string | null
  locationText: string | null
  bookingRef: string | null
  notes: string | null
  position: number
  /** ISO 8601 */
  createdAt: string
}

const TIME_PATTERN = /^(\d{2}):(\d{2})/

/** `'09:30:00'` → `'09:30'`; `null` ou formato desconhecido → `null`. */
export function trimTime(value: string | null): string | null {
  if (value === null) return null
  const match = TIME_PATTERN.exec(value)
  return match ? `${match[1] ?? ''}:${match[2] ?? ''}` : null
}

/** Converte a linha (snake_case, horas `HH:MM:SS`) no modelo da interface. Função pura. */
export function mapItineraryRow(row: ItineraryRow): ItineraryItemView {
  return {
    id: row.id,
    tripId: row.trip_id,
    day: row.day,
    startsAt: trimTime(row.starts_at_time),
    endsAt: trimTime(row.ends_at_time),
    title: row.title,
    // O banco restringe os valores; um tipo futuro desconhecido cai em "Outro".
    kind: isItineraryKind(row.kind) ? row.kind : 'other',
    kindLabel: row.kind_label,
    placeId: row.place_id,
    locationText: row.location_text,
    bookingRef: row.booking_ref,
    notes: row.notes,
    position: row.position,
    createdAt: row.created_at,
  }
}
