import { fetchPlacesSnapshot } from '@/features/places/data/places-api'
import type { PlaceView } from '@/features/places/data/place-mapper'
import type { MemberRole } from '@/features/members/roles'
import { assertComplete } from '@/lib/incomplete-data'
import type { FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import { runWrite, type RawWriteResult } from '@/lib/supabase-write'

import { parseItineraryError, type ItineraryErrorKey } from './itinerary-errors'
import type { ItineraryKind } from './itinerary-kinds'
import { mapItineraryRow, type ItineraryItemView } from './itinerary-mapper'

export const ITINERARY_SELECT =
  'id,trip_id,day,starts_at_time,ends_at_time,title,kind,kind_label,place_id,location_text,booking_ref,notes,position,created_at'

// ---------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------

export interface ItinerarySnapshot {
  items: ItineraryItemView[]
  /** Lugares salvos da viagem (nome no item e opções do formulário). */
  places: PlaceView[]
  /** Papel do usuário na viagem; `null` se não aparece como membro. */
  myRole: MemberRole | null
}

/**
 * Lê itens, lugares e o papel do usuário (a API de Lugares traz os dois últimos), em paralelo.
 * Lança em falha. A ordem final de exibição é decidida por `groupItinerary`.
 */
export async function fetchItinerarySnapshot(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<ItinerarySnapshot> {
  const [items, placesSnapshot] = await Promise.all([
    client
      .from('itinerary_items')
      .select(ITINERARY_SELECT, { count: 'exact' })
      .eq('trip_id', tripId)
      .order('day')
      .order('position')
      .order('created_at')
      .order('id'),
    fetchPlacesSnapshot(client, tripId, userId),
  ])
  if (items.error) throw new Error('Falha ao buscar o roteiro', { cause: items.error })
  assertComplete(items, 'o roteiro')
  return {
    items: items.data.map(mapItineraryRow),
    places: placesSnapshot.places,
    myRole: placesSnapshot.myRole,
  }
}

// ---------------------------------------------------------------------------------------------
// Escritas
// ---------------------------------------------------------------------------------------------

export type ItineraryFailure = { ok: false; reason: FailureReason; code: ItineraryErrorKey }
export type ItineraryWriteResult = { ok: true } | ItineraryFailure
export type ItineraryCreateResult = { ok: true; id: string } | ItineraryFailure

/** Campos editáveis (o que o formulário envia). */
export interface ItineraryInput {
  /** `YYYY-MM-DD` */
  day: string
  title: string
  kind: ItineraryKind
  /** Tipo personalizado; só vale com `kind = 'other'`. */
  kindLabel: string | null
  /** `HH:MM` ou `null`. */
  startsAt: string | null
  /** `HH:MM` ou `null`; só com `startsAt`. */
  endsAt: string | null
  placeId: string | null
  locationText: string | null
  bookingRef: string | null
  notes: string | null
}

function run<T, R extends { ok: true }>(
  context: string,
  write: () => PromiseLike<RawWriteResult<T>>,
  onData: (data: T) => R | null,
): Promise<R | ItineraryFailure> {
  return runWrite(context, write, onData, parseItineraryError)
}

/**
 * Colunas enviadas. Nunca inclui `position` (o banco põe no fim do dia, também ao trocar de dia),
 * `trip_id` (imutável), `created_by`, `id` nem datas de controle.
 */
function toColumns(input: ItineraryInput) {
  return {
    day: input.day,
    title: input.title.trim(),
    kind: input.kind,
    // O banco só aceita o nome com kind = 'other'.
    kind_label: input.kind === 'other' ? input.kindLabel : null,
    starts_at_time: input.startsAt,
    // O fim só existe com início (constraint do banco).
    ends_at_time: input.startsAt === null ? null : input.endsAt,
    place_id: input.placeId,
    // Com lugar salvo, o endereço livre não vale.
    location_text: input.placeId === null ? input.locationText : null,
    booking_ref: input.bookingRef,
    notes: input.notes,
  }
}

export function createItineraryItem(
  client: TripbookClient,
  tripId: string,
  input: ItineraryInput,
): Promise<ItineraryCreateResult> {
  return run(
    'itinerary:create',
    () =>
      client
        .from('itinerary_items')
        .insert({ trip_id: tripId, ...toColumns(input) })
        .select('id'),
    (data): { ok: true; id: string } | null => {
      const first = data[0]
      return first ? { ok: true, id: first.id } : null
    },
  )
}

export function updateItineraryItem(
  client: TripbookClient,
  tripId: string,
  itemId: string,
  input: ItineraryInput,
): Promise<ItineraryWriteResult> {
  return run(
    'itinerary:update',
    () =>
      client
        .from('itinerary_items')
        .update(toColumns(input))
        .eq('trip_id', tripId)
        .eq('id', itemId)
        .select('id'),
    (rows): { ok: true } | null => (rows.length > 0 ? { ok: true } : null),
  )
}

export function deleteItineraryItem(
  client: TripbookClient,
  tripId: string,
  itemId: string,
): Promise<ItineraryWriteResult> {
  return run(
    'itinerary:delete',
    () =>
      client.from('itinerary_items').delete().eq('trip_id', tripId).eq('id', itemId).select('id'),
    (rows): { ok: true } | null => (rows.length > 0 ? { ok: true } : null),
  )
}

/** Regrava a ordem de um dia inteiro; `itemIds` são TODOS os ids do dia, na nova ordem. */
export function reorderItineraryDay(
  client: TripbookClient,
  tripId: string,
  day: string,
  itemIds: readonly string[],
): Promise<ItineraryWriteResult> {
  return run(
    'itinerary:reorder',
    async () => {
      const { error, status } = await client.rpc('reorder_itinerary_day', {
        p_trip_id: tripId,
        p_day: day,
        p_item_ids: [...itemIds],
      })
      // A RPC não devolve linhas: o marcador evita que `data: null` vire "0 linhas afetadas".
      return { data: true, error, status }
    },
    (): { ok: true } => ({ ok: true }),
  )
}
