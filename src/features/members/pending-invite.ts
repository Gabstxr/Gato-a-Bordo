import { getSafeRedirect } from '@/lib/safe-redirect'

import { INVITE_PATH, readInviteToken } from './invite-link'

/** Chave única no localStorage (sobrevive à nova aba aberta pelo link de confirmação de e-mail). */
export const PENDING_INVITE_KEY = 'tripbook:pending-invite'
/** Validade do convite guardado: 1 hora. */
export const PENDING_INVITE_TTL_MS = 60 * 60 * 1000

/**
 * Guarda o token de um convite enquanto a pessoa entra ou cria conta, para que ele não precise
 * ir na URL. Todo acesso ao storage é protegido (modo privado/bloqueado não deve quebrar o app).
 * Nunca registre o token em log.
 */
export function savePendingInvite(token: string, now: number = Date.now()): void {
  try {
    localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify({ token, savedAt: now }))
  } catch {
    // Sem storage: a pessoa só precisará abrir o link de novo depois de entrar.
  }
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(PENDING_INVITE_KEY)
  } catch {
    // Ignorado: ver savePendingInvite.
  }
}

/** Token guardado, se existir, tiver formato válido e estiver dentro da validade; senão `null`. */
export function readPendingInvite(now: number = Date.now()): string | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(PENDING_INVITE_KEY)
  } catch {
    return null
  }
  if (raw === null) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    clearPendingInvite()
    return null
  }

  const token =
    typeof parsed === 'object' &&
    parsed !== null &&
    'token' in parsed &&
    typeof parsed.token === 'string'
      ? readInviteToken(parsed.token)
      : null
  const savedAt =
    typeof parsed === 'object' &&
    parsed !== null &&
    'savedAt' in parsed &&
    typeof parsed.savedAt === 'number'
      ? parsed.savedAt
      : null
  const fresh = savedAt !== null && now >= savedAt && now - savedAt < PENDING_INVITE_TTL_MS
  if (token === null || !fresh) {
    clearPendingInvite()
    return null
  }
  return token
}

/**
 * Destino depois de entrar: o `para` explícito (validado) tem prioridade; sem ele, um convite
 * pendente leva a `/convite`; sem nenhum dos dois, o destino padrão.
 */
export function resolvePostAuthDestination(rawDestination: string | null): string {
  if (rawDestination) return getSafeRedirect(rawDestination)
  return readPendingInvite() === null ? getSafeRedirect(null) : INVITE_PATH
}
