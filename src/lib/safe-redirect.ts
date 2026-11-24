/** Parâmetro de busca que guarda o destino depois do login. */
export const REDIRECT_PARAM = 'para'

export const DEFAULT_AFTER_SIGN_IN = '/viagens'

/** Barra ou barra invertida codificadas (`%2F`, `%5C`). */
const ENCODED_SLASH = /%(2f|5c)/i
// oxlint-disable-next-line no-control-regex -- recusar caracteres de controle é o objetivo
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * Valida um destino de redirecionamento: só caminhos internos do app.
 * Recusa URLs absolutas, protocolo relativo (`//host`), barras invertidas (`/\host`, que
 * navegadores tratam como `//`), barras codificadas, segmentos `.`/`..`, barras duplas e
 * caracteres de controle. Evita open redirect.
 */
export function getSafeRedirect(
  value: string | null | undefined,
  fallback: string = DEFAULT_AFTER_SIGN_IN,
): string {
  if (!value) return fallback
  if (!value.startsWith('/')) return fallback
  if (value.includes('\\') || CONTROL_CHARS.test(value)) return fallback

  const pathname = value.split(/[?#]/, 1)[0] ?? ''
  if (pathname.includes('//') || ENCODED_SLASH.test(pathname)) return fallback
  if (pathname.split('/').some((segment) => segment === '.' || segment === '..')) return fallback
  return value
}

/** `/entrar?para=<destino>` com o destino codificado. */
export function buildSignInPath(destination: string): string {
  return `/entrar?${REDIRECT_PARAM}=${encodeURIComponent(destination)}`
}
