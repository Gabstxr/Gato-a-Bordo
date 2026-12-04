/**
 * Edge Function billing-notice (Deno, Supabase). A regra fica em `handler.ts`. Sem login
 * (`verify_jwt = false` em `supabase/config.jsonc`): quem chama é a Central de cobrança, e a
 * assinatura é conferida no handler. Segredo: BILLING_APP_SECRET, o mesmo valor de
 * APP_SECRET_GATO_A_BORDO na Central. Sem ele, a função não inicia.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'

import { handleBillingNotice } from './handler.ts'

const MIN_SECRET_LENGTH = 32

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`variável ausente: ${name}`)
  return value
}

const secret = env('BILLING_APP_SECRET')
if (secret.length < MIN_SECRET_LENGTH) throw new Error('BILLING_APP_SECRET curto demais')

const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})

Deno.serve((request) =>
  handleBillingNotice(request, {
    secret,
    now: () => new Date(),
    async apply({ userId, version, accessUntil }) {
      const { data, error } = await admin.rpc('apply_billing_notice', {
        p_user_id: userId,
        p_version: version,
        p_access_until: accessUntil,
      })
      if (error) throw new Error(error.message)
      return data === true
    },
    logError(context, error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`billing-notice ${context}: ${message}`)
    },
  }),
)
