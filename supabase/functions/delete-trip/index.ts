/**
 * Edge Function delete-trip (Deno, Supabase). A regra fica em `handler.ts`; aqui só as
 * dependências. SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são variáveis que o
 * Supabase define sozinho nas Edge Functions: a chave service_role nunca sai daqui.
 * Deploy (passo do usuário): `npx supabase functions deploy delete-trip`.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

import { removeTripFiles } from '../_shared/trip-files.ts'
import { handleDeleteTrip } from './handler.ts'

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
  handleDeleteTrip(request, {
    async getUserId(token) {
      const { data, error } = await admin.auth.getUser(token)
      if (error || !data.user) return null
      return data.user.id
    },
    async deleteTripAsUser(token, tripId) {
      // Cliente com o token do usuário: a RLS decide se ele pode apagar.
      const asUser = createClient(url, anonKey, {
        ...clientOptions,
        global: { headers: { Authorization: `Bearer ${token}` } },
      })
      const { data, error } = await asUser.from('trips').delete().eq('id', tripId).select('id')
      if (error) throw error
      return data.length > 0
    },
    removeTripFiles: (tripId) => removeTripFiles(admin, tripId),
    runAfterResponse(task) {
      // Runtime das Edge Functions: mantém a tarefa viva depois da resposta.
      EdgeRuntime.waitUntil(task)
    },
    logError(context, error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`delete-trip ${context}: ${message}`)
    },
  }),
)
