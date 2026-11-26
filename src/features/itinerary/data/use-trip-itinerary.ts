import { useCallback } from 'react'

import { useAsyncResource, type AsyncResource } from '@/hooks/use-async-resource'
import type { TripbookClient } from '@/lib/supabase'

import { fetchItinerarySnapshot, type ItinerarySnapshot } from './itinerary-api'

export type UseTripItineraryResult = AsyncResource<ItinerarySnapshot> & {
  /** owner ou editor (viewer e não membro só leem). */
  canEdit: boolean
}

/** Roteiro, lugares e papel do usuário. `retry` refaz a busca (recarrega após cada escrita). */
export function useTripItinerary(
  client: TripbookClient,
  userId: string,
  tripId: string,
): UseTripItineraryResult {
  const load = useCallback(
    () => fetchItinerarySnapshot(client, tripId, userId),
    [client, tripId, userId],
  )
  const resource = useAsyncResource(`itinerary:${userId}:${tripId}`, load, {
    errorContext: 'itinerary:load',
  })
  const role = resource.status === 'ready' ? resource.data.myRole : null
  return { ...resource, canEdit: role === 'owner' || role === 'editor' }
}
