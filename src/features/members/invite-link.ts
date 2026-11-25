/** Token do convite: 64 caracteres hexadecimais (formato exigido pelo banco). */
const TOKEN_PATTERN = /^[0-9a-f]{64}$/

/** Rota do convite. O token vai no hash: não chega a logs de servidor nem ao Referer. */
export const INVITE_PATH = '/convite'

/** `<origem>/convite#<token>`. */
export function buildInviteLink(origin: string, token: string): string {
  return `${origin}${INVITE_PATH}#${token}`
}

/**
 * Lê o token de `location.hash` (`#<token>`). Devolve `null` se estiver ausente ou fora do
 * formato; o token é normalizado para minúsculas.
 */
export function readInviteToken(hash: string): string | null {
  const raw = (hash.startsWith('#') ? hash.slice(1) : hash).trim().toLowerCase()
  return TOKEN_PATTERN.test(raw) ? raw : null
}
