import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getUnsplashService } from './unsplash'
import { withUnsplashUtm } from './unsplash-attribution'

const RAW = {
  id: 'p1',
  alt_description: 'praia',
  urls: {
    regular: 'https://images.unsplash.com/photo-1?w=1080',
    small: 'https://images.unsplash.com/photo-1?w=400',
  },
  user: { name: 'Ana Souza', links: { html: 'https://unsplash.com/@ana' } },
  links: { download_location: 'https://api.unsplash.com/photos/p1/download' },
}

beforeEach(() => {
  vi.stubEnv('VITE_UNSPLASH_ACCESS_KEY', 'chave-de-teste')
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('getUnsplashService', () => {
  it('sem chave: null (a aba de busca não aparece)', () => {
    vi.stubEnv('VITE_UNSPLASH_ACCESS_KEY', '')
    expect(getUnsplashService()).toBeNull()
  })

  it('busca em paisagem com Client-ID e devolve fotos com UTM no perfil', async () => {
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.resolve(
        Response.json({
          total_pages: 3,
          // Fotos com hosts inesperados são descartadas.
          results: [
            RAW,
            { ...RAW, id: 'x', urls: { ...RAW.urls, regular: 'https://evil.example/a' } },
          ],
        }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    const result = await getUnsplashService()?.search('praia', 2)

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(String(url)).toContain('https://api.unsplash.com/search/photos?')
    expect(String(url)).toContain('orientation=landscape')
    expect(String(url)).toContain('page=2')
    expect(init).toMatchObject({ headers: { Authorization: 'Client-ID chave-de-teste' } })
    expect(result?.totalPages).toBe(3)
    expect(result?.photos).toHaveLength(1)
    expect(result?.photos[0]?.photographerUrl).toBe(
      'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
    )
    vi.unstubAllGlobals()
  })

  it('trackDownload faz GET no download_location e nunca rejeita', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) =>
      Promise.reject(new TypeError('Failed to fetch')),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      getUnsplashService()?.trackDownload({
        id: 'p1',
        description: '',
        imageUrl: RAW.urls.regular,
        thumbUrl: RAW.urls.small,
        photographerName: 'Ana Souza',
        photographerUrl: 'https://unsplash.com/@ana',
        downloadLocation: RAW.links.download_location,
      }),
    ).resolves.toBeUndefined()
    expect(fetchMock.mock.calls[0]?.[0]).toBe(RAW.links.download_location)
    vi.unstubAllGlobals()
  })
})

describe('withUnsplashUtm', () => {
  it('acrescenta os parâmetros de atribuição', () => {
    expect(withUnsplashUtm('https://unsplash.com/@ana')).toBe(
      'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
    )
  })
})
