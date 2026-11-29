/**
 * Edge Function delete-account (Deno, Supabase). A regra fica em `handler.ts`; aqui só as
 * dependências. SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são variáveis
 * que o Supabase define sozinho nas Edge Functions: a chave service_role nunca sai daqui.
 * Deploy (passo do usuário): `npx supabase functions deploy delete-account`.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

import { handleDeleteAccount, type PasswordCheck } from './handler.ts'

const BUCKETS_BY_DEPTH = [
  { bucket: 'trip-covers', depth: 1 }, // <trip_id>/<arquivo>
  { bucket: 'trip-journal', depth: 2 }, // <trip_id>/<entry_id>/<arquivo>
] as const
const PAGE_SIZE = 100

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`variável ausente: ${name}`)
  return value
}

const url = env('SUPABASE_URL')
const anonKey = env('SUPABASE_ANON_KEY')
const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY')
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } }
const admin = createClient(url, serviceKey, clientOptions)

/** Caminhos de todos os arquivos sob `prefix`, descendo `depth` níveis de pasta. */
async function listFiles(bucket: string, prefix: string, depth: number): Promise<string[]> {
  const paths: string[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: PAGE_SIZE, offset })
    if (error) throw error
    for (const item of data) {
      const path = `${prefix}/${item.name}`
      // Pasta: id null na Storage API.
      if (item.id === null) {
        if (depth > 1) paths.push(...(await listFiles(bucket, path, depth - 1)))
      } else {
        paths.push(path)
      }
    }
    if (data.length < PAGE_SIZE) return paths
  }
}

Deno.serve((request) =>
  handleDeleteAccount(request, {
    async getUser(token) {
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return null
      return { id: data.user.id, email: data.user.email ?? null }
    },
    async verifyPassword(email, password): Promise<PasswordCheck> {
      const client = createClient(url, anonKey, clientOptions)
      const { error } = await client.auth.signInWithPassword({ email, password })
      if (!error) {
        await client.auth.signOut({ scope: 'local' })
        return 'ok'
      }
      if (error.code === 'invalid_credentials') return 'wrong'
      return error.code === 'over_request_rate_limit' ? 'rate_limited' : 'error'
    },
    async listOwnedTripIds(userId) {
      const { data, error } = await admin
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', userId)
        .eq('role', 'owner')
      if (error) throw error
      return data.map((row) => row.trip_id as string)
    },
    async deleteUser(userId) {
      const { error } = await admin.auth.admin.deleteUser(userId)
      if (error) throw error
    },
    async listExistingTripIds(tripIds) {
      const { data, error } = await admin.from('trips').select('id').in('id', tripIds)
      if (error) throw error
      return data.map((row) => row.id as string)
    },
    async removeTripFiles(tripId) {
      for (const { bucket, depth } of BUCKETS_BY_DEPTH) {
        const paths = await listFiles(bucket, tripId, depth)
        for (let i = 0; i < paths.length; i += PAGE_SIZE) {
          const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + PAGE_SIZE))
          if (error) throw error
        }
      }
    },
    logError(context, error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`delete-account ${context}: ${message}`)
    },
  }),
)
