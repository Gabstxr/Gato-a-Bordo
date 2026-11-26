import type { MemberRole } from '@/features/members/roles'
import { assertComplete } from '@/lib/incomplete-data'
import type { PlaceCategory } from '@/lib/google-places'
import type { FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import { runWrite, type RawWriteResult } from '@/lib/supabase-write'

import { mapPlaceRow, type PlaceView } from './place-mapper'
import { parsePlaceError, type PlaceErrorKey } from './places-errors'

export const PLACE_SELECT =
  'id,trip_id,name,category,address,area,google_place_id,lat,lng,notes,visited_at,created_at'

// ---------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------

export interface PlacesSnapshot {
  places: PlaceView[]
  /** Papel do usuário na viagem; `null` se não aparece como membro. */
  myRole: MemberRole | null
}

/** Lê os lugares da viagem e o papel do usuário (duas requisições em paralelo). Lança em falha. */
export async function fetchPlacesSnapshot(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<PlacesSnapshot> {
  const [places, member] = await Promise.all([
    client
      .from('trip_places')
      .select(PLACE_SELECT, { count: 'exact' })
      .eq('trip_id', tripId)
      .order('created_at'),
    client
      .from('trip_members')
      .select('role')
      .eq('trip_id', tripId)
      .eq('user_id', userId)
      .maybeSingle(),
  ])
  if (places.error) throw new Error('Falha ao buscar os lugares', { cause: places.error })
  if (member.error) throw new Error('Falha ao buscar seu papel na viagem', { cause: member.error })
  assertComplete(places, 'os lugares')
  return { places: places.data.map(mapPlaceRow), myRole: member.data?.role ?? null }
}

// ---------------------------------------------------------------------------------------------
// Escritas
// ---------------------------------------------------------------------------------------------

export type PlaceFailure = { ok: false; reason: FailureReason; code: PlaceErrorKey }
export type PlaceWriteResult = { ok: true } | PlaceFailure
export type PlaceCreateResult = { ok: true; id: string } | PlaceFailure

/** Campos editáveis (o que o formulário envia). `visited_at` tem ação própria. */
export interface PlaceInput {
  name: string
  category: PlaceCategory
  address: string | null
  area: string | null
  googlePlaceId: string | null
  /** `lat` e `lng` vão sempre juntos ou os dois `null` (constraint do banco). */
  lat: number | null
  lng: number | null
  notes: string | null
}

function run<T, R extends { ok: true }>(
  context: string,
  write: () => PromiseLike<RawWriteResult<T>>,
  onData: (data: T) => R | null,
): Promise<R | PlaceFailure> {
  return runWrite(context, write, onData, parsePlaceError)
}

function runRows(
  context: string,
  write: () => PromiseLike<RawWriteResult<readonly unknown[]>>,
): Promise<PlaceWriteResult> {
  return run(context, write, (rows): { ok: true } | null => (rows.length > 0 ? { ok: true } : null))
}

function toColumns(input: PlaceInput, includeCategory = true) {
  // lat/lng juntos ou nenhum: um sem o outro é descartado para não violar a constraint.
  const hasCoords = input.lat !== null && input.lng !== null
  return {
    name: input.name.trim(),
    ...(includeCategory ? { category: input.category } : {}),
    address: input.address,
    area: input.area,
    google_place_id: input.googlePlaceId,
    lat: hasCoords ? input.lat : null,
    lng: hasCoords ? input.lng : null,
    notes: input.notes,
  }
}

/** Cria o lugar (owner/editor). `created_by` vem do default `auth.uid()` do banco. */
export function createPlace(
  client: TripbookClient,
  tripId: string,
  input: PlaceInput,
): Promise<PlaceCreateResult> {
  return run(
    'places:create',
    () =>
      client
        .from('trip_places')
        .insert({ trip_id: tripId, ...toColumns(input) })
        .select('id'),
    (data): { ok: true; id: string } | null => {
      const first = data[0]
      return first ? { ok: true, id: first.id } : null
    },
  )
}

/**
 * Atualiza os campos editáveis (não mexe em `visited_at` nem em `trip_id`). Com
 * `categoryChanged: false` a categoria não é enviada: uma categoria que a interface não conhece
 * (e mostra como "Outro") não é sobrescrita por um salvamento que não a tocou.
 */
export function updatePlace(
  client: TripbookClient,
  tripId: string,
  placeId: string,
  input: PlaceInput,
  { categoryChanged = true }: { categoryChanged?: boolean } = {},
): Promise<PlaceWriteResult> {
  return runRows('places:update', () =>
    client
      .from('trip_places')
      .update(toColumns(input, categoryChanged))
      .eq('trip_id', tripId)
      .eq('id', placeId)
      .select('id'),
  )
}

/** Marca como visitado (agora) ou desmarca (`null`). */
export function setPlaceVisited(
  client: TripbookClient,
  tripId: string,
  placeId: string,
  visited: boolean,
): Promise<PlaceWriteResult> {
  return runRows('places:set-visited', () =>
    client
      .from('trip_places')
      .update({ visited_at: visited ? new Date().toISOString() : null })
      .eq('trip_id', tripId)
      .eq('id', placeId)
      .select('id'),
  )
}

export function deletePlace(
  client: TripbookClient,
  tripId: string,
  placeId: string,
): Promise<PlaceWriteResult> {
  return runRows('places:delete', () =>
    client.from('trip_places').delete().eq('trip_id', tripId).eq('id', placeId).select('id'),
  )
}
