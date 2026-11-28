import { useCallback } from 'react'

import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import {
  createHousehold,
  deleteHousehold,
  fetchHouseholdsSnapshot,
  renameHousehold,
  setMemberHousehold,
  type FinanceFailure,
} from '@/features/finance/data/finance-api'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import { useAsyncResource } from '@/hooks/use-async-resource'
import { useTransientNotice } from '@/hooks/use-transient-notice'
import type { TripbookClient } from '@/lib/supabase'

import { HouseholdsSection } from './households-section'

type TripHouseholdsProps = {
  client: TripbookClient
  userId: string
  tripId: string
  className?: string
}

/**
 * Casais e famílias na aba Pessoas: carrega membros e núcleos, e owner/editor criam, renomeiam,
 * apagam e escolhem as pessoas de cada grupo. Viagem de uma pessoa só não mostra nada.
 */
export function TripHouseholds({ client, userId, tripId, className }: TripHouseholdsProps) {
  const load = useCallback(() => fetchHouseholdsSnapshot(client, tripId), [client, tripId])
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.households)
  const data = useAsyncResource(`households:${userId}:${tripId}`, load, {
    errorContext: 'households:list',
    subscribe,
  })
  const { notice, announce, clear } = useTransientNotice()

  if (data.status === 'loading') {
    return (
      <div aria-busy="true" className={className}>
        <span className="sr-only">Carregando casais e famílias…</span>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="mt-3 h-16 w-full" />
      </div>
    )
  }
  if (data.status === 'error') {
    return (
      <ErrorState
        className={className}
        title="Não conseguimos carregar casais e famílias"
        error={data.error}
        onRetry={data.retry}
      />
    )
  }

  const { members, households } = data.data
  if (members.length <= 1) return null
  const role = members.find((member) => member.userId === userId)?.role
  const canEdit = role === 'owner' || role === 'editor'

  async function afterWrite<T extends { ok: true } | FinanceFailure>(
    promise: Promise<T>,
    message: string,
  ): Promise<T> {
    clear()
    const result = await promise
    if (result.ok) {
      announce(message)
      data.retry()
    }
    return result
  }

  return (
    <div className={className}>
      <HouseholdsSection
        notice={notice}
        households={households}
        members={members}
        canEdit={canEdit}
        onCreate={(input) =>
          afterWrite(createHousehold(client, tripId, input), 'Casal/família criado.')
        }
        onRename={(id, name) =>
          afterWrite(renameHousehold(client, tripId, id, name), 'Nome atualizado.')
        }
        onDelete={(id) => afterWrite(deleteHousehold(client, tripId, id), 'Casal/família apagado.')}
        onAssign={(memberId, householdId) =>
          afterWrite(
            setMemberHousehold(client, tripId, memberId, householdId),
            'Casal/família da pessoa atualizado.',
          )
        }
      />
    </div>
  )
}
