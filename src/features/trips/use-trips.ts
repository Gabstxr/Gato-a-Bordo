import { useAuth } from '@/features/auth/use-auth'

import { fetchTrips } from './trips-api'
import type { Trip } from './types'
import { useTripsResource } from './use-trips-resource'

/** `unavailable`: sem backend configurado ou sem sessão (não há o que buscar). */
export type TripsStatus = 'loading' | 'error' | 'ready' | 'unavailable'

export interface UseTripsResult {
  trips: Trip[]
  status: TripsStatus
  /** Refaz a busca (usado pelo estado de erro). */
  retry: () => void
  /** Causa da falha quando `status === 'error'` (ex.: leitura cortada). */
  error?: unknown
}

const NO_TRIPS: Trip[] = []

/**
 * Viagens do usuário logado, por data de início. Ponto único de acesso à lista de viagens.
 * Recarrega sozinho depois de `notifyTripsChanged()` (ex.: ao criar uma viagem).
 */
export function useTrips(): UseTripsResult {
  const auth = useAuth()
  const signedIn = auth.status === 'signed-in'
  const client = signedIn ? auth.client : null
  const scope = signedIn ? `trips:${auth.user.id}` : null
  const result = useTripsResource(client, scope, fetchTrips, 'trips:list')

  if (auth.status === 'unconfigured' || auth.status === 'signed-out') {
    return { trips: NO_TRIPS, status: 'unavailable', retry: result.retry }
  }
  if (result.status === 'ready') return { trips: result.data, status: 'ready', retry: result.retry }
  if (result.status === 'error') {
    return { trips: NO_TRIPS, status: 'error', retry: result.retry, error: result.error }
  }
  return { trips: NO_TRIPS, status: result.status, retry: result.retry }
}
