import { useCallback } from 'react'

import { useAsyncResource, type AsyncResource } from '@/hooks/use-async-resource'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import type { TripbookClient } from '@/lib/supabase'

import { fetchJournalEntry } from './journal-api'
import type { JournalEntryView } from './journal-mapper'

/**
 * Uma entrada do diário (escopo por usuário, como os demais hooks), buscada pelo id (não procurada na lista). `entryId` indefinido = não
 * busca (tela de nova entrada): fica em "carregando", então só leia o resultado com um id.
 * `data` nulo = a entrada não existe (ou a RLS a esconde).
 */
export function useJournalEntry(
  client: TripbookClient,
  userId: string,
  tripId: string,
  entryId: string | undefined,
): AsyncResource<JournalEntryView | null> {
  const load = useCallback(
    () =>
      entryId === undefined ? Promise.resolve(null) : fetchJournalEntry(client, tripId, entryId),
    [client, tripId, entryId],
  )
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.journalEntry)
  return useAsyncResource(
    entryId === undefined ? null : `journal-entry:${userId}:${tripId}:${entryId}`,
    load,
    {
      errorContext: 'journal:load-entry',
      subscribe,
    },
  )
}
