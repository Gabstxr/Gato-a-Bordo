import type { Session, User } from '@supabase/supabase-js'
import { createContext } from 'react'

import type { TripbookClient } from '@/lib/supabase'

export type AuthStatus = 'loading' | 'signed-in' | 'signed-out' | 'unconfigured'

export type AuthState =
  | { status: 'loading'; client: TripbookClient | null; session: null; user: null }
  | { status: 'unconfigured'; client: null; session: null; user: null }
  | { status: 'signed-out'; client: TripbookClient; session: null; user: null }
  | { status: 'signed-in'; client: TripbookClient; session: Session; user: User }

export type SignInResult = { ok: true } | { ok: false; message: string }

export type SignUpResult =
  { ok: true; needsEmailConfirmation: boolean } | { ok: false; message: string }

export interface SignInInput {
  email: string
  password: string
}

export interface SignUpInput extends SignInInput {
  displayName: string
}

export type AuthContextValue = AuthState & {
  signIn: (input: SignInInput) => Promise<SignInResult>
  signUp: (input: SignUpInput) => Promise<SignUpResult>
  /** Encerra a sessão. Retorna `false` se o servidor recusou. */
  signOut: () => Promise<boolean>
}

/**
 * Contexto de autenticação. Em produção é preenchido pelo `AuthProvider`; em testes pode
 * receber um valor falso diretamente (`<AuthContext.Provider value={...}>`).
 */
export const AuthContext = createContext<AuthContextValue | null>(null)
