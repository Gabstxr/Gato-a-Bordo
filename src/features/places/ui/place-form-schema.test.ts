import { describe, expect, it } from 'vitest'

import {
  emptyPlaceValues,
  placeFormSchema,
  toPlaceInput,
  valuesFromPlace,
  type PlaceFormValues,
} from './place-form-schema'

function parse(overrides: Partial<PlaceFormValues>) {
  return placeFormSchema.safeParse({ ...emptyPlaceValues(), name: 'Mirante', ...overrides })
}

describe('placeFormSchema', () => {
  it('aceita só o nome e apara os textos', () => {
    const result = parse({ name: '  Mirante  ', notes: '  ok ' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.name).toBe('Mirante')
      expect(result.data.notes).toBe('ok')
    }
  })

  it('exige nome (e recusa só espaços)', () => {
    expect(parse({ name: '' }).success).toBe(false)
    expect(parse({ name: '   ' }).success).toBe(false)
  })

  it('respeita os limites do banco', () => {
    expect(parse({ name: 'a'.repeat(120) }).success).toBe(true)
    expect(parse({ name: 'a'.repeat(121) }).success).toBe(false)
    expect(parse({ address: 'a'.repeat(300) }).success).toBe(true)
    expect(parse({ address: 'a'.repeat(301) }).success).toBe(false)
    expect(parse({ area: 'a'.repeat(120) }).success).toBe(true)
    expect(parse({ area: 'a'.repeat(121) }).success).toBe(false)
    expect(parse({ notes: 'a'.repeat(2000) }).success).toBe(true)
    expect(parse({ notes: 'a'.repeat(2001) }).success).toBe(false)
  })

  it('recusa categoria fora da lista', () => {
    const result = placeFormSchema.safeParse({ ...emptyPlaceValues(), name: 'X', category: 'spa' })
    expect(result.success).toBe(false)
  })

  it('lat e lng vão juntos ou os dois nulos, dentro dos limites', () => {
    expect(parse({ lat: 10, lng: 20 }).success).toBe(true)
    expect(parse({ lat: 10, lng: null }).success).toBe(false)
    expect(parse({ lat: null, lng: 20 }).success).toBe(false)
    expect(parse({ lat: 91, lng: 20 }).success).toBe(false)
    expect(parse({ lat: 10, lng: 181 }).success).toBe(false)
  })
})

describe('toPlaceInput / valuesFromPlace', () => {
  it('texto vazio vira null', () => {
    expect(toPlaceInput({ ...emptyPlaceValues(), name: 'A' })).toEqual({
      name: 'A',
      category: 'other',
      address: null,
      area: null,
      googlePlaceId: null,
      lat: null,
      lng: null,
      notes: null,
    })
  })

  it('ida e volta com um lugar existente', () => {
    const values = valuesFromPlace({
      id: 'p1',
      tripId: 't1',
      name: 'Museu',
      category: 'museum',
      address: 'Rua A',
      area: null,
      googlePlaceId: 'g1',
      lat: 1,
      lng: 2,
      notes: null,
      visitedAt: null,
      createdAt: '2026-11-01T00:00:00Z',
    })
    expect(values.area).toBe('')
    expect(toPlaceInput(values)).toMatchObject({
      name: 'Museu',
      address: 'Rua A',
      area: null,
      googlePlaceId: 'g1',
      lat: 1,
      lng: 2,
    })
  })
})
