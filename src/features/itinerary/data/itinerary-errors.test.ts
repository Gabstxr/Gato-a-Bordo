import { describe, expect, it } from 'vitest'

import {
  itineraryErrorMessage,
  parseItineraryError,
  type ItineraryErrorKey,
} from './itinerary-errors'

describe('parseItineraryError', () => {
  it('reconhece as mensagens estáveis do banco', () => {
    expect(parseItineraryError({ code: 'P0001', message: 'itinerary_day_out_of_trip' })).toBe(
      'day_out_of_trip',
    )
    expect(parseItineraryError({ code: 'P0001', message: ' too_many_itinerary_items \n' })).toBe(
      'too_many_items',
    )
    expect(parseItineraryError({ code: 'P0001', message: 'itinerary_reorder_mismatch' })).toBe(
      'reorder_mismatch',
    )
  })

  it('not_allowed, not_authenticated, campo imutável e 42501 são permissão', () => {
    expect(parseItineraryError({ code: '42501', message: 'not_allowed' })).toBe('not_allowed')
    expect(parseItineraryError({ code: '42501', message: 'not_authenticated' })).toBe('not_allowed')
    expect(parseItineraryError({ code: '42501', message: 'itinerary_immutable_field' })).toBe(
      'not_allowed',
    )
    expect(parseItineraryError({ code: '42501', message: 'permission denied for table' })).toBe(
      'not_allowed',
    )
  })

  it('23503 (lugar apagado) e 23514 (checks)', () => {
    expect(
      parseItineraryError({
        code: '23503',
        message:
          'insert or update on table "itinerary_items" violates foreign key constraint "itinerary_items_place_fkey"',
      }),
    ).toBe('place_missing')
    expect(parseItineraryError({ code: '23514', message: 'violates check' })).toBe('invalid_data')
  })

  it('23503 de outra constraint não vira place_missing', () => {
    expect(
      parseItineraryError({
        code: '23503',
        message: 'violates foreign key constraint "itinerary_items_trip_id_fkey"',
      }),
    ).toBe('unknown')
    expect(parseItineraryError({ code: '23503' })).toBe('unknown')
  })

  it('deadlock (40P01) e serialização (40001) viram conflict', () => {
    expect(parseItineraryError({ code: '40P01', message: 'deadlock detected' })).toBe('conflict')
    expect(parseItineraryError({ code: '40001', message: 'could not serialize access' })).toBe(
      'conflict',
    )
  })

  it('o resto vira unknown', () => {
    expect(parseItineraryError({ code: 'P0001', message: 'algo_novo' })).toBe('unknown')
    expect(parseItineraryError({})).toBe('unknown')
    expect(parseItineraryError(null)).toBe('unknown')
    expect(parseItineraryError(undefined)).toBe('unknown')
  })
})

describe('itineraryErrorMessage', () => {
  it('textos exigidos pelo produto', () => {
    expect(itineraryErrorMessage('server', 'day_out_of_trip')).toBe(
      'Escolha um dia dentro das datas da viagem.',
    )
    expect(itineraryErrorMessage('server', 'reorder_mismatch')).toBe(
      'O dia mudou enquanto você reordenava; confira e tente de novo.',
    )
    expect(itineraryErrorMessage('server', 'place_missing')).toBe(
      'O lugar escolhido não existe mais.',
    )
    expect(itineraryErrorMessage('server', 'too_many_items')).toMatch(/1000 itens/)
    expect(itineraryErrorMessage('server', 'conflict')).toBe(
      'Outra pessoa alterou o roteiro ao mesmo tempo; tente de novo.',
    )
  })

  const KEYS: readonly Exclude<ItineraryErrorKey, 'unknown'>[] = [
    'day_out_of_trip',
    'too_many_items',
    'reorder_mismatch',
    'place_missing',
    'invalid_data',
    'conflict',
    'not_allowed',
    'not_allowed_or_missing',
  ]

  it.each(KEYS)('%s tem mensagem própria, em pt-BR e sem o código cru', (key) => {
    const message = itineraryErrorMessage('server', key)
    expect(message.length).toBeGreaterThan(10)
    expect(message).not.toContain(key)
    expect(message).toBe(itineraryErrorMessage('network', key))
  })

  it('unknown diferencia rede de recusa do servidor', () => {
    expect(itineraryErrorMessage('network', 'unknown')).toMatch(/conexão/)
    expect(itineraryErrorMessage('server', 'unknown')).toMatch(/recusou/)
  })
})
