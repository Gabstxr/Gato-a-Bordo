import { Outlet, useParams } from 'react-router'

import { RequireAuth } from '@/features/auth/require-auth'

import { EXAMPLE_TRIP_ID } from './example-trip'

/** `/viagens/exemplo` é pública (pré-visualização); as demais viagens exigem sessão. */
export function TripRouteGuard() {
  const { tripId } = useParams()
  return tripId === EXAMPLE_TRIP_ID ? <Outlet /> : <RequireAuth />
}
