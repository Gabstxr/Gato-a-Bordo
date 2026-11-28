// Links de atribuição do Unsplash, sem zod: o crédito da capa (JS principal) importa daqui.

const UTM = 'utm_source=tripbook&utm_medium=referral'

/** Página inicial do Unsplash com UTM, para o crédito "no Unsplash". */
export const UNSPLASH_HOME_URL = `https://unsplash.com/?${UTM}`

/** Acrescenta os parâmetros UTM de atribuição a uma URL do Unsplash. */
export function withUnsplashUtm(url: string): string {
  const parsed = new URL(url)
  parsed.searchParams.set('utm_source', 'tripbook')
  parsed.searchParams.set('utm_medium', 'referral')
  return parsed.toString()
}
