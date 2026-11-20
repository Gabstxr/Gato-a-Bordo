import type { Trip } from './types'

export type TripsStatus = 'loading' | 'error' | 'ready'

export interface UseTripsResult {
  trips: Trip[]
  status: TripsStatus
  /** Refaz a busca (usado pelo estado de erro). */
  retry: () => void
}

const NO_TRIPS: Trip[] = []

function noop() {}

/**
 * Viagens do usuário. Ponto único de acesso aos dados de viagens.
 * Ainda não há backend: retorna sempre uma lista vazia, pronta.
 */
export function useTrips(): UseTripsResult {
  // TODO: conectar ao Supabase (backend-engineer)
  return { trips: NO_TRIPS, status: 'ready', retry: noop }
}
