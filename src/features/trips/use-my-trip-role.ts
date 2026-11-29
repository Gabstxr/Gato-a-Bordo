import { useCallback } from 'react'

import { useAuth } from '@/features/auth/use-auth'
import type { AsyncResource } from '@/hooks/use-async-resource'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { fetchMyTripRole } from './trips-api'
import { useTripsResource } from './use-trips-resource'

export type TripRole = Database['public']['Enums']['trip_role']

/** Papel do usuário na viagem (`null` = não é membro). Sem sessão, fica em "carregando". */
export function useMyTripRole(tripId: string | null): AsyncResource<TripRole | null> {
  const auth = useAuth()
  const userId = auth.status === 'signed-in' ? auth.user.id : null
  const load = useCallback(
    (client: TripbookClient) =>
      tripId && userId ? fetchMyTripRole(client, tripId, userId) : Promise.resolve(null),
    [tripId, userId],
  )
  return useTripsResource(
    auth.status === 'signed-in' ? auth.client : null,
    tripId && userId ? `trip-role:${userId}:${tripId}` : null,
    load,
    'trips:my-role',
  )
}

/** Dono e editor mudam os dados da viagem (a RLS confere de novo no banco). */
export function canEditTrip(role: TripRole | null | undefined): boolean {
  return role === 'owner' || role === 'editor'
}
