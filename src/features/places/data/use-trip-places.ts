import { useCallback } from 'react'

import { useAsyncResource, type AsyncResource } from '@/hooks/use-async-resource'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import type { TripbookClient } from '@/lib/supabase'

import { fetchPlacesSnapshot, type PlacesSnapshot } from './places-api'

export type UseTripPlacesResult = AsyncResource<PlacesSnapshot> & {
  /** owner ou editor (viewer e não membro só leem). */
  canEdit: boolean
}

/** Lugares da viagem e o papel do usuário. `retry` refaz a busca (recarrega após cada escrita). */
export function useTripPlaces(
  client: TripbookClient,
  userId: string,
  tripId: string,
): UseTripPlacesResult {
  const load = useCallback(
    () => fetchPlacesSnapshot(client, tripId, userId),
    [client, tripId, userId],
  )
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.places)
  const resource = useAsyncResource(`places:${userId}:${tripId}`, load, {
    errorContext: 'places:load',
    subscribe,
  })
  const role = resource.status === 'ready' ? resource.data.myRole : null
  return { ...resource, canEdit: role === 'owner' || role === 'editor' }
}
