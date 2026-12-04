/**
 * Edge Function delete-account: a pessoa logada exclui a PRÓPRIA conta.
 *
 * Este arquivo não depende do Deno (os testes do Vitest o importam); `index.ts` liga as
 * dependências ao Supabase. Passos:
 *   1. O usuário vem do JWT do header Authorization (conferido no Auth), nunca do corpo.
 *   2. A senha atual é conferida no Auth (quem pega o aparelho com a sessão aberta não
 *      exclui a conta; mesma regra de "Alterar senha").
 *   3. Cancela a assinatura na Central de cobrança (se ligada). Se não der, a conta NÃO é
 *      apagada: a pessoa continuaria sendo cobrada sem ter como entrar para cancelar.
 *   4. Guarda as viagens em que a pessoa é owner e apaga o usuário em auth.users. O
 *      trigger on_auth_user_deleted (migration 20261206000001) transfere ou apaga as
 *      viagens e anonimiza o perfil na mesma transação.
 *   5. Das viagens guardadas, as que sumiram têm os arquivos do Storage apagados (SQL não
 *      apaga objeto do Storage). Falha aqui não desfaz a exclusão: fica registrada no log
 *      e os arquivos órfãos não são lidos por ninguém (as políticas exigem ser membro).
 *
 * Respostas: 200 { deleted: true } | 400 invalid_request | 401 not_authenticated
 *   | 403 wrong_password | 405 method_not_allowed | 429 too_many_attempts
 *   | 500 server_error | 502 subscription_not_canceled.
 */

export interface AuthUser {
  id: string
  email: string | null
}

export type PasswordCheck = 'ok' | 'wrong' | 'rate_limited' | 'error'

export interface DeleteAccountDeps {
  /** Usuário dono do token, ou null se o token não vale. */
  getUser: (accessToken: string) => Promise<AuthUser | null>
  verifyPassword: (email: string, password: string) => Promise<PasswordCheck>
  /** Cancela a renovação na Central; lança se não houver certeza de que cancelou. */
  cancelSubscription: (accessToken: string) => Promise<void>
  listOwnedTripIds: (userId: string) => Promise<string[]>
  deleteUser: (userId: string) => Promise<void>
  /** Dos ids recebidos, os que ainda existem em trips. */
  listExistingTripIds: (tripIds: string[]) => Promise<string[]>
  removeTripFiles: (tripId: string) => Promise<void>
  /** Registra só o contexto e a mensagem do erro (nunca token, senha ou chave). */
  logError: (context: string, error: unknown) => void
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export type DeleteAccountError =
  | 'invalid_request'
  | 'not_authenticated'
  | 'wrong_password'
  | 'method_not_allowed'
  | 'too_many_attempts'
  | 'server_error'
  | 'subscription_not_canceled'

const MAX_PASSWORD_LENGTH = 1024

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

const fail = (status: number, error: DeleteAccountError) => json(status, { error })

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match?.[1] ?? null
}

async function readPassword(request: Request): Promise<string | null> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null || !('password' in body)) return null
  const { password } = body
  if (typeof password !== 'string' || password.length === 0) return null
  return password.length > MAX_PASSWORD_LENGTH ? null : password
}

export async function handleDeleteAccount(
  request: Request,
  deps: DeleteAccountDeps,
): Promise<Response> {
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'POST') return fail(405, 'method_not_allowed')

  const token = bearerToken(request)
  if (token === null) return fail(401, 'not_authenticated')

  let user: AuthUser | null
  try {
    user = await deps.getUser(token)
  } catch (error) {
    deps.logError('get-user', error)
    return fail(500, 'server_error')
  }
  if (user === null || user.email === null) return fail(401, 'not_authenticated')

  const password = await readPassword(request)
  if (password === null) return fail(400, 'invalid_request')

  let ownedTripIds: string[]
  try {
    const check = await deps.verifyPassword(user.email, password)
    if (check === 'wrong') return fail(403, 'wrong_password')
    if (check === 'rate_limited') return fail(429, 'too_many_attempts')
    if (check === 'error') return fail(500, 'server_error')

    try {
      await deps.cancelSubscription(token)
    } catch (error) {
      deps.logError('cancel-subscription', error)
      return fail(502, 'subscription_not_canceled')
    }

    ownedTripIds = await deps.listOwnedTripIds(user.id)
    await deps.deleteUser(user.id)
  } catch (error) {
    deps.logError('delete-account', error)
    return fail(500, 'server_error')
  }

  // A conta já foi excluída: daqui em diante, erro só vai para o log.
  await removeFilesOfDeletedTrips(ownedTripIds, deps)
  return json(200, { deleted: true })
}

async function removeFilesOfDeletedTrips(ownedTripIds: string[], deps: DeleteAccountDeps) {
  if (ownedTripIds.length === 0) return
  let remaining: Set<string>
  try {
    remaining = new Set(await deps.listExistingTripIds(ownedTripIds))
  } catch (error) {
    deps.logError('list-trips', error)
    return
  }
  for (const tripId of ownedTripIds) {
    if (remaining.has(tripId)) continue
    try {
      await deps.removeTripFiles(tripId)
    } catch (error) {
      deps.logError('remove-trip-files', error)
    }
  }
}
