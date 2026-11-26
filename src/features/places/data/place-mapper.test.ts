import { describe, expect, it } from 'vitest'

import { mapPlaceRow, type PlaceRow } from './place-mapper'

const ROW: PlaceRow = {
  id: 'p1',
  trip_id: 't1',
  name: 'Mirante da Sé',
  category: 'viewpoint',
  address: 'Rua Augusta, Lisboa',
  area: 'Alfama',
  google_place_id: 'g1',
  lat: 38.7,
  lng: -9.1,
  notes: 'Ir ao pôr do sol',
  visited_at: '2026-11-10T18:00:00Z',
  created_at: '2026-11-01T10:00:00Z',
}

describe('mapPlaceRow', () => {
  it('converte snake_case em camelCase', () => {
    expect(mapPlaceRow(ROW)).toEqual({
      id: 'p1',
      tripId: 't1',
      name: 'Mirante da Sé',
      category: 'viewpoint',
      address: 'Rua Augusta, Lisboa',
      area: 'Alfama',
      googlePlaceId: 'g1',
      lat: 38.7,
      lng: -9.1,
      notes: 'Ir ao pôr do sol',
      visitedAt: '2026-11-10T18:00:00Z',
      createdAt: '2026-11-01T10:00:00Z',
    })
  })

  it('mantém nulos', () => {
    const place = mapPlaceRow({
      ...ROW,
      address: null,
      area: null,
      google_place_id: null,
      lat: null,
      lng: null,
      notes: null,
      visited_at: null,
    })
    expect(place.visitedAt).toBeNull()
    expect(place.lat).toBeNull()
    expect(place.googlePlaceId).toBeNull()
  })

  it('categoria desconhecida vira "other"', () => {
    expect(mapPlaceRow({ ...ROW, category: 'spa' }).category).toBe('other')
  })
})
