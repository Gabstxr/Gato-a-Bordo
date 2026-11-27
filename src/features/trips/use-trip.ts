import { useCallback } from 'react'

import { useAuth } from '@/features/auth/use-auth'
import type { TripbookClient } from '@/lib/supabase'

import { EXAMPLE_TRIP, EXAMPLE_TRIP_ID } from './example-trip'
import { TRIP_TABLES } from './realtime/trip-change-bus'
import { useTripTableRefresh } from './realtime/use-trip-table-refresh'
import { fetchTrip, isUuid } from './trips-api'
import type { Trip } from './types'
import { useTripsResource } from './use-trips-resource'

type Retry = { retry: () => void }

export type UseTripResult =
  | (Retry & { status: 'loading'; trip: undefined; isExample: false })
  | (Retry & { status: 'error'; trip: undefined; isExample: false })
  | (Retry & { status: 'not-found'; trip: undefined; isExample: false })
  | (Retry & { status: 'unavailable'; trip: undefined; isExample: false })
  | (Retry & { status: 'ready'; trip: Trip; isExample: boolean })

/**
 * Uma viagem pelo id da rota. `exemplo` devolve a viagem de pré-visualização; ids que não são
 * UUID viram "não encontrada" sem consultar o servidor.
 */
export function useTrip(tripId: string | undefined): UseTripResult {
  const auth = useAuth()
  const isExample = tripId === EXAMPLE_TRIP_ID
  const validId = tripId !== undefined && !isExample && isUuid(tripId) ? tripId : null
  const signedIn = auth.status === 'signed-in'

  const load = useCallback(
    (client: TripbookClient) => (validId ? fetchTrip(client, validId) : Promise.resolve(null)),
    [validId],
  )
  const subscribeRealtime = useTripTableRefresh(validId ?? undefined, TRIP_TABLES.trips)
  const result = useTripsResource(
    signedIn ? auth.client : null,
    signedIn && validId ? `trip:${auth.user.id}:${validId}` : null,
    load,
    'trips:detail',
    subscribeRealtime,
  )
  const { retry } = result

  if (isExample) return { status: 'ready', trip: EXAMPLE_TRIP, isExample: true, retry }
  if (validId === null) return { status: 'not-found', trip: undefined, isExample: false, retry }
  if (auth.status === 'unconfigured' || auth.status === 'signed-out') {
    return { status: 'unavailable', trip: undefined, isExample: false, retry }
  }
  if (result.status === 'loading')
    return { status: 'loading', trip: undefined, isExample: false, retry }
  if (result.status === 'error')
    return { status: 'error', trip: undefined, isExample: false, retry }
  return result.data
    ? { status: 'ready', trip: result.data, isExample: false, retry }
    : { status: 'not-found', trip: undefined, isExample: false, retry }
}
