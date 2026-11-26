import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  buildGoogleMapsUrl,
  getPointsOfInterestService,
  mapGoogleTypesToCategory,
} from './google-places'

describe('mapGoogleTypesToCategory', () => {
  it.each([
    [['restaurant'], 'food'],
    [['cafe'], 'food'],
    [['bakery'], 'food'],
    [['museum'], 'museum'],
    [['art_gallery'], 'museum'],
    [['park'], 'nature'],
    [['beach'], 'nature'],
    [['lodging'], 'lodging'],
    [['hotel'], 'lodging'],
    [['bar'], 'nightlife'],
    [['night_club'], 'nightlife'],
    [['tourist_attraction'], 'attraction'],
    [['shopping_mall'], 'shopping'],
    [['store'], 'shopping'],
    [['observation_deck'], 'viewpoint'],
    [['bank'], 'other'],
    [[], 'other'],
  ] as const)('%j vira %s', (types, expected) => {
    expect(mapGoogleTypesToCategory(types)).toBe(expected)
  })

  it('vale o primeiro tipo reconhecido, ignorando os desconhecidos', () => {
    expect(mapGoogleTypesToCategory(['point_of_interest', 'museum', 'tourist_attraction'])).toBe(
      'museum',
    )
  })
})

describe('buildGoogleMapsUrl', () => {
  it('usa nome, endereço e place id codificados', () => {
    const url = new URL(
      buildGoogleMapsUrl({ googlePlaceId: 'ChIJ abc', name: 'Café & Cia', address: 'Rua A, 1' }),
    )
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/')
    expect(url.searchParams.get('api')).toBe('1')
    expect(url.searchParams.get('query')).toBe('Café & Cia Rua A, 1')
    expect(url.searchParams.get('query_place_id')).toBe('ChIJ abc')
  })
  it('sem place id, só nome e endereço', () => {
    const url = buildGoogleMapsUrl({ name: 'Museu', address: null })
    expect(url).toBe('https://www.google.com/maps/search/?api=1&query=Museu')
    expect(url).not.toContain('query_place_id')
  })
})

describe('getPointsOfInterestService', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  it('devolve null sem chave', () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
    expect(getPointsOfInterestService()).toBeNull()
  })
  it('devolve o serviço com chave, sem carregar a API', () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'chave-de-teste')
    const service = getPointsOfInterestService()
    expect(service).not.toBeNull()
    expect(service).toBe(getPointsOfInterestService())
  })
})
