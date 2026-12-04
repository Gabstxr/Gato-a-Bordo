import { FunctionsHttpError, type Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'

import { clearPendingInvite } from '@/features/members/pending-invite'
import { reportError } from '@/lib/report-error'
import { getSafeRedirect, REDIRECT_PARAM } from '@/lib/safe-redirect'
import { supabase, type TripbookClient } from '@/lib/supabase'

import {
  AuthContext,
  type AuthContextValue,
  type AuthActionResult,
  type AuthState,
  type ChangePasswordInput,
  type SignInInput,
  type SignInResult,
  type SignUpInput,
  type SignUpResult,
} from './auth-context'
import { GENERIC_AUTH_ERROR, translateAuthError, translateCallbackError } from './auth-errors'

type AuthProviderProps = {
  children: ReactNode
  /** Cliente injetável (testes). Padrão: o cliente do app, ou `null` sem backend. */
  client?: TripbookClient | null
}

/** Parâmetros que o Supabase põe na URL de volta (query ou hash) num login externo. */
const CALLBACK_PARAMS = ['error', 'error_code', 'error_description', 'code', 'sb_flow_id']

function hasCallbackParams(params: URLSearchParams): boolean {
  return CALLBACK_PARAMS.some((name) => params.has(name))
}

/**
 * Se a URL atual é uma volta do Google (ou de link do e-mail) que falhou, tira os parâmetros
 * dela (para o erro não voltar ao recarregar) e retorna `true`. Mesmo jeito do supabase-js ao
 * limpar o `code`: `replaceState` mantendo o `state` do router.
 */
function consumeFailedCallbackUrl(): boolean {
  const url = new URL(window.location.href)
  // Só a volta do Google (sempre em /entrar). Link de senha com `code` recusado fica com a
  // própria /redefinir-senha. O router não vê o `replaceState`: `useSearchParams` ainda traz os
  // parâmetros antigos, então nenhuma página deve ler `error`/`code` depois daqui.
  if (url.pathname !== '/entrar') return false
  const hash = new URLSearchParams(url.hash.slice(1))
  const inSearch = hasCallbackParams(url.searchParams)
  const inHash = hasCallbackParams(hash)
  if (!inSearch && !inHash) return false
  for (const name of CALLBACK_PARAMS) {
    url.searchParams.delete(name)
    hash.delete(name)
  }
  url.hash = inHash ? hash.toString() : url.hash
  window.history.replaceState(window.history.state, '', url.toString())
  return true
}

function stateFor(client: TripbookClient, session: Session | null): AuthState {
  return session
    ? { status: 'signed-in', client, session, user: session.user }
    : { status: 'signed-out', client, session: null, user: null }
}

/** Só o código da nossa função: um 502 do caminho não diz se a conta foi ou não excluída. */
async function isSubscriptionNotCanceled(response: Response): Promise<boolean> {
  if (response.status !== 502) return false
  const body: unknown = await response.json().catch(() => null)
  return (
    typeof body === 'object' &&
    body !== null &&
    'error' in body &&
    body.error === 'subscription_not_canceled'
  )
}

/** Mantém a sessão do Supabase Auth e expõe entrar, criar conta e sair. */
export function AuthProvider({ children, client = supabase }: AuthProviderProps) {
  const [state, setState] = useState<AuthState>(() =>
    client
      ? { status: 'loading', client, session: null, user: null }
      : { status: 'unconfigured', client: null, session: null, user: null },
  )

  const [recovering, setRecovering] = useState(false)
  const [callbackError, setCallbackError] = useState<string | null>(null)

  useEffect(() => {
    if (!client) return
    let active = true
    // O cliente troca sozinho o `code` da volta do Google por sessão (`detectSessionInUrl`, PKCE).
    // Aqui só aparece o que deu errado nessa volta: `initialize` devolve o erro já guardado.
    void client.auth
      .initialize()
      .then(({ error }) => {
        if (!active || !error || !consumeFailedCallbackUrl()) return
        setCallbackError(translateCallbackError(error))
      })
      .catch((error: unknown) => {
        reportError(error, 'auth:initialize')
      })
    return () => {
      active = false
    }
  }, [client])

  useEffect(() => {
    if (!client) return
    // INITIAL_SESSION chega logo após a inscrição com a sessão salva (ou null).
    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Sessão expirada ou logout em outra aba: o convite guardado era de quem saiu. Roda antes
      // do setState, então o efeito da página de convite (que regrava o token do hash ao ficar
      // deslogada) acontece depois e continua valendo. INITIAL_SESSION sem sessão não limpa:
      // é o retorno do login/confirmação de e-mail com o convite pendente.
      if (event === 'SIGNED_OUT') {
        clearPendingInvite()
        setRecovering(false)
      }
      // Link de "esqueci a senha" aberto neste navegador (PKCE): libera definir a senha nova.
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setState(stateFor(client, session))
    })
    return () => {
      data.subscription.unsubscribe()
    }
  }, [client])

  const signIn = useCallback(
    async ({ email, password }: SignInInput): Promise<SignInResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      setCallbackError(null)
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
      setCallbackError(null)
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

  const signInWithGoogle = useCallback(
    async (rawDestination: string | null): Promise<AuthActionResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      setCallbackError(null)
      // O convite pendente fica no localStorage e sobrevive à ida ao Google; o `para` vai na URL
      // de volta (validado de novo ao chegar).
      const destination = getSafeRedirect(rawDestination, '')
      const query = destination ? `?${REDIRECT_PARAM}=${encodeURIComponent(destination)}` : ''
      try {
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: `${window.location.origin}/entrar${query}` },
        })
        if (error) {
          reportError(error, 'auth:google')
          return { ok: false, message: GENERIC_AUTH_ERROR }
        }
        return { ok: true }
      } catch (error) {
        reportError(error, 'auth:google')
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

  const requestPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        // O Supabase responde igual com ou sem conta para o e-mail: não revela quem tem conta.
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/redefinir-senha`,
        })
        return error ? { ok: false, message: translateAuthError(error) } : { ok: true }
      } catch (error) {
        reportError(error, 'auth:reset-request')
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
    },
    [client],
  )

  const updatePassword = useCallback(
    async (newPassword: string, context: string): Promise<AuthActionResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        const { error } = await client.auth.updateUser({ password: newPassword })
        return error ? { ok: false, message: translateAuthError(error) } : { ok: true }
      } catch (error) {
        reportError(error, context)
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
    },
    [client],
  )

  const email = state.status === 'signed-in' ? (state.user.email ?? null) : null
  const changePassword = useCallback(
    async ({ currentPassword, newPassword }: ChangePasswordInput): Promise<AuthActionResult> => {
      if (!client || email === null) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        // Confere a senha atual: quem pega o aparelho com a sessão aberta não troca a senha.
        const { error } = await client.auth.signInWithPassword({ email, password: currentPassword })
        if (error) {
          const wrong =
            error.code === 'invalid_credentials' || /invalid login credentials/i.test(error.message)
          return {
            ok: false,
            message: wrong ? 'Senha atual incorreta.' : translateAuthError(error),
          }
        }
      } catch (error) {
        reportError(error, 'auth:change-password')
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
      return updatePassword(newPassword, 'auth:change-password')
    },
    [client, email, updatePassword],
  )

  const setNewPassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (!recovering) {
        return { ok: false, message: 'Este link não vale mais. Peça outro em "Esqueci a senha".' }
      }
      const result = await updatePassword(newPassword, 'auth:recovery')
      if (result.ok) setRecovering(false)
      return result
    },
    [recovering, updatePassword],
  )

  const deleteAccount = useCallback(
    async (currentPassword: string): Promise<AuthActionResult> => {
      if (!client) return { ok: false, message: GENERIC_AUTH_ERROR }
      try {
        const { error } = await client.functions.invoke('delete-account', {
          body: { password: currentPassword },
        })
        if (error) {
          const context: unknown = error instanceof FunctionsHttpError ? error.context : null
          const status = context instanceof Response ? context.status : null
          if (status === 403) return { ok: false, message: 'Senha atual incorreta.' }
          if (status === 429) {
            return {
              ok: false,
              message: 'Muitas tentativas. Espere alguns minutos e tente de novo.',
            }
          }
          if (status === 401) {
            return { ok: false, message: 'Sua sessão expirou. Entre de novo e tente outra vez.' }
          }
          reportError(error, 'auth:delete-account')
          if (context instanceof Response && (await isSubscriptionNotCanceled(context))) {
            return {
              ok: false,
              message:
                'Não conseguimos cancelar sua assinatura agora, então a conta não foi excluída. Tente de novo em alguns minutos.',
            }
          }
          return { ok: false, message: GENERIC_AUTH_ERROR }
        }
      } catch (error) {
        reportError(error, 'auth:delete-account')
        return { ok: false, message: GENERIC_AUTH_ERROR }
      }
      // A conta já não existe: limpa a sessão só aqui (o servidor já a invalidou).
      clearPendingInvite()
      try {
        const { error } = await client.auth.signOut({ scope: 'local' })
        if (error) reportError(error, 'auth:delete-account-sign-out')
      } catch (error) {
        reportError(error, 'auth:delete-account-sign-out')
      }
      return { ok: true }
    },
    [client],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      ...state,
      signIn,
      signUp,
      signInWithGoogle,
      callbackError,
      signOut,
      requestPasswordReset,
      changePassword,
      setNewPassword,
      deleteAccount,
      recovering,
    }),
    [
      state,
      signIn,
      signUp,
      signInWithGoogle,
      callbackError,
      signOut,
      requestPasswordReset,
      changePassword,
      setNewPassword,
      deleteAccount,
      recovering,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
