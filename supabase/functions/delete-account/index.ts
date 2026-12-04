/**
 * Edge Function delete-account (Deno, Supabase). A regra fica em `handler.ts`; aqui só as
 * dependências. SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são variáveis
 * que o Supabase define sozinho nas Edge Functions: a chave service_role nunca sai daqui.
 * BILLING_URL (opcional): endereço da Central de cobrança para este app. Ausente = cobrança
 * desligada, e nada é cancelado.
 * Deploy (passo do usuário): `npx supabase functions deploy delete-account`.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

import { removeTripFiles } from '../_shared/trip-files.ts'
import { createCancelSubscription } from './cancel-subscription.ts'
import { handleDeleteAccount, type PasswordCheck } from './handler.ts'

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
    cancelSubscription: createCancelSubscription(Deno.env.get('BILLING_URL')),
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
    removeTripFiles: (tripId) => removeTripFiles(admin, tripId),
    logError(context, error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`delete-account ${context}: ${message}`)
    },
  }),
)
