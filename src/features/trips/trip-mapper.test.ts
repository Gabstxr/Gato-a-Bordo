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
    cover_url: null,
    cover_credit_name: null,
    cover_credit_url: null,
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

  it('capa enviada: usa a URL assinada', () => {
    expect(
      mapTripRow(row({ cover_path: 'x/cover.webp' }), 'https://cdn.example/capa.webp').cover,
    ).toEqual({
      kind: 'storage',
      url: 'https://cdn.example/capa.webp',
      path: 'x/cover.webp',
    })
    expect(mapTripRow(row())).not.toHaveProperty('cover')
  })

  it('capa do Unsplash: URL e crédito, sem precisar de URL assinada', () => {
    const trip = mapTripRow(
      row({
        cover_url: 'https://images.unsplash.com/photo-1?w=1080',
        cover_credit_name: 'Ana Souza',
        cover_credit_url: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
      }),
    )
    expect(trip.cover).toEqual({
      kind: 'unsplash',
      url: 'https://images.unsplash.com/photo-1?w=1080',
      credit: {
        name: 'Ana Souza',
        url: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
      },
    })
  })

  it('cover_url sem crédito completo não vira capa (nunca exibe foto sem crédito)', () => {
    const trip = mapTripRow(row({ cover_url: 'https://images.unsplash.com/photo-1' }))
    expect(trip).not.toHaveProperty('cover')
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
    expect(trips.map((trip) => trip.cover?.url)).toEqual(['https://signed/a', undefined, undefined])
  })
})
