import { describe, expect, it } from 'vitest'

import { filterPlaces, groupPlacesByArea, OTHER_PLACES_LABEL } from './group-places'
import type { PlaceView } from './place-mapper'

function place(overrides: Partial<PlaceView> & { name: string }): PlaceView {
  return {
    id: overrides.name,
    tripId: 't1',
    category: 'other',
    address: null,
    area: null,
    googlePlaceId: null,
    lat: null,
    lng: null,
    notes: null,
    visitedAt: null,
    createdAt: '2026-11-01T10:00:00Z',
    ...overrides,
  }
}

describe('groupPlacesByArea', () => {
  it('ordena grupos e itens em ordem alfabética pt-BR', () => {
    const groups = groupPlacesByArea([
      place({ name: 'Zé', area: 'Belém' }),
      place({ name: 'Árvore', area: 'Belém' }),
      place({ name: 'Bar', area: 'Alfama' }),
      place({ name: 'Ábaco', area: 'Chiado' }),
    ])
    expect(groups.map((group) => group.label)).toEqual(['Alfama', 'Belém', 'Chiado'])
    expect(groups[1]?.places.map((item) => item.name)).toEqual(['Árvore', 'Zé'])
  })

  it('sem área vai para "Outros lugares", no fim, mesmo com área vazia ou em branco', () => {
    const groups = groupPlacesByArea([
      place({ name: 'Sem área' }),
      place({ name: 'Espaços', area: '   ' }),
      place({ name: 'Zona', area: 'Zebra' }),
    ])
    expect(groups.map((group) => group.label)).toEqual(['Zebra', OTHER_PLACES_LABEL])
    expect(groups[1]?.area).toBeNull()
    expect(groups[1]?.places.map((item) => item.name)).toEqual(['Espaços', 'Sem área'])
  })

  it('junta áreas que diferem só por maiúsculas e acentos', () => {
    const groups = groupPlacesByArea([
      place({ name: 'A', area: 'São Paulo' }),
      place({ name: 'B', area: 'sao paulo' }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.places).toHaveLength(2)
  })

  it('lista vazia não gera grupos', () => {
    expect(groupPlacesByArea([])).toEqual([])
  })
})

describe('filterPlaces', () => {
  const places = [
    place({ name: 'A', category: 'food' }),
    place({ name: 'B', category: 'food', visitedAt: '2026-11-02T10:00:00Z' }),
    place({ name: 'C', category: 'museum', visitedAt: '2026-11-02T10:00:00Z' }),
  ]

  it('"to-visit" mostra só os não visitados e "visited" só os visitados', () => {
    expect(filterPlaces(places, { category: 'all', visit: 'to-visit' }).map((p) => p.name)).toEqual(
      ['A'],
    )
    expect(filterPlaces(places, { category: 'all', visit: 'visited' }).map((p) => p.name)).toEqual([
      'B',
      'C',
    ])
    expect(filterPlaces(places, { category: 'all', visit: 'all' })).toHaveLength(3)
  })

  it('combina categoria e visita', () => {
    expect(filterPlaces(places, { category: 'food', visit: 'visited' }).map((p) => p.name)).toEqual(
      ['B'],
    )
  })
})
