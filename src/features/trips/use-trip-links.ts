import { useAuth } from '@/features/auth/use-auth'

import { fetchTripLinks, type TripLink } from './trips-api'
import type { TripsStatus } from './use-trips'
import { useTripsResource } from './use-trips-resource'

export interface UseTripLinksResult {
  links: TripLink[]
  status: TripsStatus
  retry: () => void
}

const NO_LINKS: TripLink[] = []

/**
 * Id e título das viagens do usuário logado, para menus (sidebar). Consulta leve, sem capas.
 * Recarrega sozinho depois de `notifyTripsChanged()`.
 */
export function useTripLinks(): UseTripLinksResult {
  const auth = useAuth()
  const signedIn = auth.status === 'signed-in'
  const client = signedIn ? auth.client : null
  const scope = signedIn ? `trip-links:${auth.user.id}` : null
  const result = useTripsResource(client, scope, fetchTripLinks, 'trips:links')

  if (auth.status === 'unconfigured' || auth.status === 'signed-out') {
    return { links: NO_LINKS, status: 'unavailable', retry: result.retry }
  }
  if (result.status === 'ready') return { links: result.data, status: 'ready', retry: result.retry }
  if (result.status === 'error') return { links: NO_LINKS, status: 'error', retry: result.retry }
  return { links: NO_LINKS, status: 'loading', retry: result.retry }
}
