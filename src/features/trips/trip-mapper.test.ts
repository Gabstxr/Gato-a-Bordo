import { describe, expect, it } from 'vitest'

import { mapTripRow, mapTripRows, type TripRow } from './trip-mapper'

function row(overrides: Partial<TripRow> = {}): TripRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Férias de inverno',
    destination: 'Bariloche',
    start_date: '2027-07-10',
    end_date: '2027-07-18',
    currency: 'ARS',
    budget_cents: 1234567,
    cover_path: null,
    created_by: '22222222-2222-4222-8222-222222222222',
    created_at: '2026-11-19T10:00:00Z',
    updated_at: '2026-11-19T10:00:00Z',
    ...overrides,
  }
}

describe('mapTripRow', () => {
  it('converte snake_case no modelo da interface', () => {
    expect(mapTripRow(row())).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Férias de inverno',
      destination: 'Bariloche',
      startDate: '2027-07-10',
      endDate: '2027-07-18',
      currency: 'ARS',
      budgetCents: 1234567,
    })
  })

  it('mantém orçamento nulo como null', () => {
    expect(mapTripRow(row({ budget_cents: null })).budgetCents).toBeNull()
  })

  it('inclui a URL da capa só quando informada', () => {
    expect(mapTripRow(row(), 'https://cdn.example/capa.webp').coverUrl).toBe(
      'https://cdn.example/capa.webp',
    )
    expect(mapTripRow(row())).not.toHaveProperty('coverUrl')
  })

  it('não expõe campos internos (created_by, cover_path)', () => {
    const trip = mapTripRow(row({ cover_path: 'x/cover.jpg' }))
    expect(trip).not.toHaveProperty('created_by')
    expect(trip).not.toHaveProperty('cover_path')
    expect(trip).not.toHaveProperty('createdBy')
  })
})

describe('mapTripRows', () => {
  it('associa cada capa pelo cover_path e preserva a ordem', () => {
    const a = row({ id: 'a', cover_path: 'a/cover.jpg' })
    const b = row({ id: 'b', cover_path: null })
    const c = row({ id: 'c', cover_path: 'c/cover.png' })
    const urls = new Map([
      ['a/cover.jpg', 'https://signed/a'],
      // c sem URL assinada (falha ao assinar): fica sem capa
    ])

    const trips = mapTripRows([a, b, c], urls)

    expect(trips.map((trip) => trip.id)).toEqual(['a', 'b', 'c'])
    expect(trips.map((trip) => trip.coverUrl)).toEqual(['https://signed/a', undefined, undefined])
  })
})
