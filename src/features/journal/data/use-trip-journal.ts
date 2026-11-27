import { useCallback } from 'react'

import { useAsyncResource, type AsyncResource } from '@/hooks/use-async-resource'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import type { TripbookClient } from '@/lib/supabase'

import { fetchJournalSnapshot, type JournalSnapshot } from './journal-api'
import type { JournalEntryView } from './journal-mapper'

export type UseTripJournalResult = AsyncResource<JournalSnapshot> & {
  /** Membro atual da viagem (qualquer papel): lê e escreve entradas. */
  isMember: boolean
  /** Só o autor edita (e só enquanto for membro). */
  canEditEntry: (entry: JournalEntryView) => boolean
  /** O autor ou o dono da viagem apaga. */
  canDeleteEntry: (entry: JournalEntryView) => boolean
}

/** Entradas do diário, nomes dos membros e o papel do usuário. `retry` recarrega. */
export function useTripJournal(
  client: TripbookClient,
  userId: string,
  tripId: string,
): UseTripJournalResult {
  const load = useCallback(
    () => fetchJournalSnapshot(client, tripId, userId),
    [client, tripId, userId],
  )
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.journal)
  const resource = useAsyncResource(`journal:${userId}:${tripId}`, load, {
    errorContext: 'journal:load',
    subscribe,
  })
  const role = resource.status === 'ready' ? resource.data.myRole : null
  const isMember = role !== null
  return {
    ...resource,
    isMember,
    canEditEntry: (entry) => isMember && entry.createdBy === userId,
    canDeleteEntry: (entry) => isMember && (entry.createdBy === userId || role === 'owner'),
  }
}
