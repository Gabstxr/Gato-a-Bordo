import { useEffect, useState } from 'react'

import { useAuth } from '@/features/auth/use-auth'

import { toRealtimeClient } from './realtime-client'
import { acquireTripChannel, type RealtimeStatus } from './trip-channel'

/**
 * Mantém UMA assinatura em tempo real da viagem enquanto ela estiver aberta (monte no layout da
 * viagem). Com `tripId` indefinido (exemplo, id inválido) ou sem sessão, não assina nada.
 * As mudanças chegam aos cadernos por `useTripTableRefresh`. Devolve o status da conexão;
 * `null` quando não há assinatura.
 */
export function useTripRealtime(tripId: string | undefined): RealtimeStatus | null {
  const auth = useAuth()
  const client = auth.status === 'signed-in' ? auth.client : null
  const [state, setState] = useState<{ key: string; status: RealtimeStatus } | null>(null)
  const key = client && tripId ? tripId : null

  useEffect(() => {
    if (!client || !tripId) return
    return acquireTripChannel(client, toRealtimeClient(client), tripId, (status) => {
      setState({ key: tripId, status })
    })
  }, [client, tripId])

  return key !== null && state?.key === key ? state.status : null
}
