import { createClient, type Session } from '@supabase/supabase-js'
import { vi } from 'vitest'

import type {
  AuthActionResult,
  AuthContextValue,
  SignInResult,
  SignUpResult,
} from '@/features/auth/auth-context'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

export const TEST_SUPABASE_URL = 'http://127.0.0.1:54321'

/**
 * Cliente de teste. Sem `fetch`, fica inerte (nenhuma chamada sem uso explícito); com `fetch`,
 * as requisições passam pela função falsa, sem rede.
 */
export function testClient(fetch?: typeof globalThis.fetch): TripbookClient {
  return createClient<Database>(TEST_SUPABASE_URL, 'chave-anon-de-teste', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    ...(fetch ? { global: { fetch } } : {}),
  })
}

/** Sessão falsa (tokens fictícios, sem valor fora dos testes). */
export function fakeSession(userId = '00000000-0000-4000-8000-000000000001'): Session {
  return {
    access_token: 'token-de-teste',
    refresh_token: 'refresh-de-teste',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      aud: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      email: 'pessoa@exemplo.com',
      created_at: '2026-11-01T00:00:00Z',
    },
  }
}

function actions() {
  return {
    signIn: vi.fn(async (): Promise<SignInResult> => ({ ok: true })),
    signUp: vi.fn(async (): Promise<SignUpResult> => ({ ok: true, needsEmailConfirmation: true })),
    signInWithGoogle: vi.fn(async (): Promise<AuthActionResult> => ({ ok: true })),
    callbackError: null,
    signOut: vi.fn(async () => true),
    requestPasswordReset: vi.fn(async (): Promise<AuthActionResult> => ({ ok: true })),
    changePassword: vi.fn(async (): Promise<AuthActionResult> => ({ ok: true })),
    setNewPassword: vi.fn(async (): Promise<AuthActionResult> => ({ ok: true })),
    deleteAccount: vi.fn(async (): Promise<AuthActionResult> => ({ ok: true })),
    recovering: false,
  }
}

/** Valor de contexto de auth para testes, sem depender de um Supabase real. */
export function fakeAuth(
  status: 'loading' | 'signed-in' | 'signed-out' | 'unconfigured',
  client: TripbookClient = testClient(),
): AuthContextValue {
  if (status === 'unconfigured') {
    return { status, client: null, session: null, user: null, ...actions() }
  }
  if (status === 'loading') {
    return { status, client: null, session: null, user: null, ...actions() }
  }
  if (status === 'signed-in') {
    const session = fakeSession()
    return { status, client, session, user: session.user, ...actions() }
  }
  return { status, client, session: null, user: null, ...actions() }
}
