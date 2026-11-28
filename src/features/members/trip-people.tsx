import { Users } from 'lucide-react'
import { useCallback } from 'react'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { TripHouseholds } from '@/features/finance/ui/households/trip-households'
import { useAuth } from '@/features/auth/use-auth'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import { useAsyncResource } from '@/hooks/use-async-resource'
import type { TripbookClient } from '@/lib/supabase'

import { InviteSection } from './invite-section'
import { LeaveTripSection } from './leave-trip-section'
import { MemberList } from './member-list'
import { changeMemberRole, fetchMembers, findMemberRole, removeMember } from './members-api'
import type { AssignableRole } from './roles'

type TripPeopleProps = {
  tripId: string
}

/** Pessoas de uma viagem real: lista, casais e famílias, convites (dono) e saída (editor/leitor). */
export function TripPeople({ tripId }: TripPeopleProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return <TripPeopleContent client={auth.client} userId={auth.user.id} tripId={tripId} />
}

type ContentProps = { client: TripbookClient; userId: string; tripId: string }

function TripPeopleContent({ client, userId, tripId }: ContentProps) {
  const load = useCallback(() => fetchMembers(client, tripId), [client, tripId])
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.members)
  const members = useAsyncResource(`members:${userId}:${tripId}`, load, {
    errorContext: 'members:list',
    subscribe,
  })

  if (members.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando pessoas…</span>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="mt-3 h-20 w-full" />
      </div>
    )
  }
  if (members.status === 'error') {
    return (
      <ErrorState
        title="Não conseguimos carregar as pessoas"
        error={members.error}
        onRetry={members.retry}
      />
    )
  }
  if (members.data.length === 0) {
    return (
      <EmptyState
        icon={Users}
        headingLevel="h3"
        title="Nenhuma pessoa encontrada"
        description={<p>Não achamos ninguém nesta viagem. Atualize a página.</p>}
      />
    )
  }

  const role = findMemberRole(members.data, userId)

  async function changeRole(memberId: string, next: AssignableRole) {
    const result = await changeMemberRole(client, tripId, memberId, next)
    if (result.ok) members.retry()
    return result
  }

  async function remove(memberId: string) {
    const result = await removeMember(client, tripId, memberId)
    if (result.ok) members.retry()
    return result
  }

  return (
    <>
      <MemberList
        members={members.data}
        currentUserId={userId}
        canManage={role === 'owner'}
        onChangeRole={changeRole}
        onRemove={remove}
      />
      <TripHouseholds className="mt-12" client={client} userId={userId} tripId={tripId} />
      {role === 'owner' ? <InviteSection client={client} userId={userId} tripId={tripId} /> : null}
      {role === 'editor' || role === 'viewer' ? (
        <LeaveTripSection client={client} tripId={tripId} userId={userId} />
      ) : null}
    </>
  )
}
