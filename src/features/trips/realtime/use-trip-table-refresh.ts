import { useCallback } from 'react'

import { subscribeTripTables } from './trip-change-bus'

/**
 * Para um hook de dados reagir ao tempo real: devolve o `subscribe` que `useAsyncResource`
 * espera. Quando uma das `tables` da viagem muda (ou o canal reconecta), faz uma recarga
 * silenciosa, coalescida. `tables` deve ser uma constante (ver `TRIP_TABLES`).
 * Sem `tripId`, ou fora de uma viagem aberta (ninguém emite), não faz nada.
 */
export function useTripTableRefresh(
  tripId: string | undefined,
  tables: readonly string[],
): (refetch: () => void, refetchSilently: () => void) => () => void {
  return useCallback(
    (_refetch: () => void, refetchSilently: () => void) =>
      tripId ? subscribeTripTables(tripId, tables, refetchSilently) : () => undefined,
    [tripId, tables],
  )
}
