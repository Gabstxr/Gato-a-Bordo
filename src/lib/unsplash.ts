import { z } from 'zod'

import { reportError } from '@/lib/report-error'

/** Foto do Unsplash pronta para uso como capa (hotlink; nada é copiado para o Storage). */
export interface UnsplashPhoto {
  id: string
  /** Descrição para texto alternativo (pode ser vazia). */
  description: string
  /** `urls.regular`: vai para `trips.cover_url`. */
  imageUrl: string
  /** Miniatura para a grade de resultados. */
  thumbUrl: string
  photographerName: string
  /** Perfil do fotógrafo, com `utm_source=tripbook&utm_medium=referral`. */
  photographerUrl: string
  /** Endpoint que deve receber um GET quando a foto é escolhida. */
  downloadLocation: string
}

export interface UnsplashSearchResult {
  photos: UnsplashPhoto[]
  totalPages: number
}

/** Interface mínima do serviço (fácil de trocar por um mock nos testes). */
export interface UnsplashService {
  /** Fotos em paisagem. Rejeita em falha de rede, limite de uso ou resposta inválida. */
  search(query: string, page?: number, signal?: AbortSignal): Promise<UnsplashSearchResult>
  /** Registra a "descarga" da foto escolhida (exigência das diretrizes). Nunca rejeita. */
  trackDownload(photo: UnsplashPhoto): Promise<void>
}

const API_ORIGIN = 'https://api.unsplash.com'
const UTM = 'utm_source=tripbook&utm_medium=referral'
const PER_PAGE = 12

/** Página inicial do Unsplash com UTM, para o crédito "no Unsplash". */
export const UNSPLASH_HOME_URL = `https://unsplash.com/?${UTM}`

/** Acrescenta os parâmetros UTM de atribuição a uma URL do Unsplash. */
export function withUnsplashUtm(url: string): string {
  const parsed = new URL(url)
  parsed.searchParams.set('utm_source', 'tripbook')
  parsed.searchParams.set('utm_medium', 'referral')
  return parsed.toString()
}

function hostUrl(host: string) {
  return z.url({ protocol: /^https$/, hostname: new RegExp(`^${host.replaceAll('.', '\\.')}$`) })
}

const responseSchema = z.object({
  total_pages: z.number().int().nonnegative(),
  results: z.array(z.unknown()),
})

const photoSchema = z.object({
  id: z.string().min(1),
  alt_description: z.string().nullish(),
  description: z.string().nullish(),
  urls: z.object({
    regular: hostUrl('images.unsplash.com'),
    small: hostUrl('images.unsplash.com'),
  }),
  user: z.object({
    name: z.string().trim().min(1).max(120),
    links: z.object({ html: hostUrl('unsplash.com') }),
  }),
  links: z.object({ download_location: hostUrl('api.unsplash.com') }),
})

/** Converte um resultado da API; descarta o que não tiver o formato/hosts esperados. */
function toPhoto(raw: unknown): UnsplashPhoto | null {
  const parsed = photoSchema.safeParse(raw)
  if (!parsed.success) return null
  const photo = parsed.data
  return {
    id: photo.id,
    description: photo.alt_description ?? photo.description ?? '',
    imageUrl: photo.urls.regular,
    thumbUrl: photo.urls.small,
    photographerName: photo.user.name,
    photographerUrl: withUnsplashUtm(photo.user.links.html),
    downloadLocation: photo.links.download_location,
  }
}

function createUnsplashService(accessKey: string): UnsplashService {
  const headers = { Authorization: `Client-ID ${accessKey}`, 'Accept-Version': 'v1' }

  return {
    async search(query, page = 1, signal) {
      const params = new URLSearchParams({
        query,
        orientation: 'landscape',
        per_page: String(PER_PAGE),
        page: String(page),
      })
      const init: RequestInit = { headers }
      if (signal) init.signal = signal
      const response = await fetch(`${API_ORIGIN}/search/photos?${params.toString()}`, init)
      if (!response.ok) throw new Error(`Unsplash respondeu ${String(response.status)}`)
      const body = responseSchema.parse(await response.json())
      const photos = body.results.flatMap((item) => {
        const photo = toPhoto(item)
        return photo ? [photo] : []
      })
      return { photos, totalPages: body.total_pages }
    },
    async trackDownload(photo) {
      // Só envia a chave para o host da API (a URL já foi validada em `toPhoto`).
      try {
        const response = await fetch(photo.downloadLocation, { headers })
        if (!response.ok)
          reportError(new Error(`status ${String(response.status)}`), 'unsplash:download')
      } catch (error) {
        reportError(error, 'unsplash:download')
      }
    },
  }
}

let cached: { key: string; service: UnsplashService } | null = null

/** Serviço do Unsplash, ou `null` sem `VITE_UNSPLASH_ACCESS_KEY` (a aba de busca não aparece). */
export function getUnsplashService(): UnsplashService | null {
  const key = import.meta.env.VITE_UNSPLASH_ACCESS_KEY?.trim()
  if (!key) return null
  if (cached?.key !== key) cached = { key, service: createUnsplashService(key) }
  return cached.service
}
