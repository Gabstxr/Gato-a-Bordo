import { useCallback } from 'react'

import { useAsyncResource } from '@/hooks/use-async-resource'
import type { TripbookClient } from '@/lib/supabase'

export interface Profile {
  displayName: string
}

export type UseProfileResult =
  | { status: 'loading'; profile: undefined; retry: () => void }
  | { status: 'error'; profile: undefined; retry: () => void }
  | { status: 'ready'; profile: Profile | null; retry: () => void }

async function fetchProfile(client: TripbookClient, userId: string): Promise<Profile | null> {
  const { data, error } = await client
    .from('profiles')
    .select('display_name')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw new Error('Falha ao buscar o perfil', { cause: error })
  return data ? { displayName: data.display_name } : null
}

/** Perfil (`profiles`) do usuário informado. Ignora respostas de requisições obsoletas. */
export function useProfile(client: TripbookClient, userId: string): UseProfileResult {
  const load = useCallback(() => fetchProfile(client, userId), [client, userId])
  const result = useAsyncResource(`profile:${userId}`, load, { errorContext: 'profile:load' })
  return result.status === 'ready'
    ? { status: 'ready', profile: result.data, retry: result.retry }
    : { status: result.status, profile: undefined, retry: result.retry }
}
