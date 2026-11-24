import { useCallback } from 'react'

import { useAsyncResource, type AsyncResource } from '@/hooks/use-async-resource'
import type { TripbookClient } from '@/lib/supabase'

import { onTripsChanged } from './trips-events'

/**
 * Dados de viagens: `useAsyncResource` com recarga automática em `notifyTripsChanged()`.
 * Sem cliente ou com `scope` nulo, não busca nada (fica em "carregando").
 * `load` deve ser estável (useCallback ou função de módulo).
 */
export function useTripsResource<T>(
  client: TripbookClient | null,
  scope: string | null,
  load: (client: TripbookClient) => Promise<T>,
  errorContext = 'trips:load',
): AsyncResource<T> {
  const loadWithClient = useCallback(
    () => (client ? load(client) : Promise.reject(new Error('Sem cliente Supabase'))),
    [client, load],
  )
  return useAsyncResource(client ? scope : null, loadWithClient, {
    errorContext,
    subscribe: onTripsChanged,
  })
}
