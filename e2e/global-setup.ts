import { createClient } from '@supabase/supabase-js'

import { SEED_USERS, type TestUser } from './fixtures/users'
import {
  LOCAL_SUPABASE_ANON_KEY,
  LOCAL_SUPABASE_URL,
  SKIP_REASON_ENV,
} from './support/local-supabase'

/** O Auth local responde? Sem ele, os testes pulam (ver `e2e/support/test.ts`). */
async function isLocalSupabaseUp(): Promise<boolean> {
  try {
    const response = await fetch(`${LOCAL_SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: LOCAL_SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(3_000),
    })
    return response.ok
  } catch {
    return false
  }
}

/** Entra com o usuário; se a conta não existe, cria pelo cadastro comum. Idempotente. */
async function ensureUser(user: TestUser): Promise<void> {
  const client = createClient(LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const signIn = await client.auth.signInWithPassword(user)
  if (!signIn.error) return

  const signUp = await client.auth.signUp({
    email: user.email,
    password: user.password,
    options: { data: { display_name: user.displayName } },
  })
  if (signUp.error) {
    throw new Error(`Não deu para criar ${user.email} no Auth local: ${signUp.error.message}`)
  }
  if (!signUp.data.session) {
    throw new Error(
      `O Auth local pediu confirmação de e-mail para ${user.email}. Nos E2E, deixe ` +
        '`[auth.email] enable_confirmations = false` no supabase/config.toml (o padrão do CLI).',
    )
  }
}

export default async function globalSetup(): Promise<void> {
  if (!(await isLocalSupabaseUp())) {
    // Os workers herdam o process.env do runner: cada teste pula com esta mensagem.
    process.env[SKIP_REASON_ENV] =
      `Supabase local fora do ar em ${LOCAL_SUPABASE_URL}. Rode "npx supabase start" ` +
      '(exige Docker) e depois "npm run test:e2e". Ver docs/PENDENCIAS.md, item 1.4.'
    console.warn(`\n[e2e] ${process.env[SKIP_REASON_ENV]}\n`)
    return
  }
  for (const user of SEED_USERS) await ensureUser(user)
}
