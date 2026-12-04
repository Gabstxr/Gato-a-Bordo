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

/** Resultado das ações de senha: sucesso ou mensagem já traduzida. */
export type AuthActionResult = { ok: true } | { ok: false; message: string }

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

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
  /**
   * Leva ao login do Google (OAuth com PKCE). Na volta, o cliente troca o `code` por sessão em
   * `/entrar`, com o `para` repassado. Só retorna se não deu para sair do app.
   */
  signInWithGoogle: (rawDestination: string | null) => Promise<AuthActionResult>
  /**
   * Erro traduzido da volta do Google (ou de um link do e-mail) que não virou sessão: cancelado,
   * expirado ou troca do `code` recusada. Some ao tentar entrar de novo.
   */
  callbackError: string | null
  /** Encerra a sessão. Retorna `false` se o servidor recusou. */
  signOut: () => Promise<boolean>
  /** Envia o e-mail de "esqueci a senha" com link para `/redefinir-senha`. */
  requestPasswordReset: (email: string) => Promise<AuthActionResult>
  /** Conta: confere a senha atual e troca pela nova. */
  changePassword: (input: ChangePasswordInput) => Promise<AuthActionResult>
  /** Link de recuperação: define a senha nova sem pedir a atual (só com `recovering`). */
  setNewPassword: (newPassword: string) => Promise<AuthActionResult>
  /**
   * Conta: exclui a conta pela Edge Function `delete-account` (que confere a senha atual) e,
   * com sucesso, limpa a sessão neste navegador.
   */
  deleteAccount: (currentPassword: string) => Promise<AuthActionResult>
  /**
   * `true` depois que a pessoa abriu o link de "esqueci a senha" neste navegador (evento
   * `PASSWORD_RECOVERY`); volta a `false` ao definir a senha ou sair.
   */
  recovering: boolean
}

/**
 * Contexto de autenticação. Em produção é preenchido pelo `AuthProvider`; em testes pode
 * receber um valor falso diretamente (`<AuthContext.Provider value={...}>`).
 */
export const AuthContext = createContext<AuthContextValue | null>(null)
