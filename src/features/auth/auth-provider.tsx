import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { clearPendingInvite } from '@/features/members/pending-invite'
import { reportError } from '@/lib/report-error'
import { supabase, type TripbookClient } from '@/lib/supabase'

import {
  AuthContext,
  type AuthContextValue,
  type AuthState,
  type SignInInput,
  type SignInResult,
  type SignUpInput,
  type SignUpResult,
} from './auth-context'
import { GENERIC_AUTH_ERROR, translateAuthError } from './auth-errors'

type AuthProviderProps = {
  children: ReactNode
  /** Cliente injetável (testes). Padrão: o cliente do app, ou `null` sem backend. */
  client?: TripbookClient | null
}

function stateFor(client: TripbookClient, session: Session | null): AuthState {
  return session
    ? { status: 'signed-in', client, session, user: session.user }
    : { status: 'signed-out', client, session: null, user: null }
}

/** Mantém a sessão do Supabase Auth e expõe entrar, criar conta e sair. */
export function AuthProvider({ children, client = supabase }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>(() =>
    client
      ? { status: 'loading', client, session: null, user: null }
      : { status: 'unconfigured', client: null, session: null, user: null },
  )

  useEffect(() => {
    if (!client) return
    // INITIAL_SESSION chega logo após a inscrição com a sessão salva (ou null).
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Sessão expirada ou logout em outra aba: o convite guardado era de quem saiu. Roda antes
      // do setState, então o efeito da página de convite (que regrava o token do hash ao ficar
      // deslogada) acontece depois e continua valendo. INITIAL_SESSION sem sessão não limpa:
      // é o retorno do login/confirmação de e-mail com o convite pendente.
      if (event === 'SIGNED_OUT') clearPendingInvite()
      setState(stateFor(client, session))
    })
    return () => {
      data.subscription.unsubscribe()
    }
  }, [client])

  const signIn = useCallback(
    async ({ email, password }: SignInInput): Promise<SignInResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        const { error } = await client.auth.signInWithPassword({ email, password })
        return error ? { ok: false, message: translateAuthError(error) } : { ok: true }
      } catch (error) {
        reportError(error, 'auth:sign-in')
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
    },
    [client],
  )

  const signUp = useCallback(
    async ({ email, password, displayName }: SignUpInput): Promise<SignUpResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName },
            emailRedirectTo: `${window.location.origin}/entrar`,
          },
        })
        if (error) return { ok: false, message: translateAuthError(error) }
        // Com confirmação de e-mail ativa não vem sessão. (Se o e-mail já existir, o Supabase
        // responde igual, sem sessão, para não revelar quais e-mails têm conta.)
        return { ok: true, needsEmailConfirmation: data.session === null }
      } catch (error) {
        reportError(error, 'auth:sign-up')
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
    },
    [client],
  )

  const signOut = useCallback(async (): Promise<boolean> => {
    if (!client) return false
    try {
      // Convite guardado é de quem estava na sessão: não pode vazar para a próxima pessoa.
      clearPendingInvite()
      const { error } = await client.auth.signOut()
      if (error) reportError(error, 'auth:sign-out')
      return error === null
    } catch (error) {
      reportError(error, 'auth:sign-out')
      return false
    }
  }, [client])

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, signIn, signUp, signOut }),
    [state, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
