import { describe, expect, it } from 'vitest'

import { parsePlaceError, placeErrorMessage, type PlaceErrorKey } from './places-errors'

describe('parsePlaceError', () => {
  it('reconhece as mensagens estáveis do trigger', () => {
    expect(parsePlaceError({ message: 'place_already_saved', code: 'P0001' })).toBe(
      'place_already_saved',
    )
    expect(parsePlaceError({ message: ' too_many_places \n', code: 'P0001' })).toBe(
      'too_many_places',
    )
  })

  it('23505 (índice de segurança) vira lugar duplicado', () => {
    expect(
      parsePlaceError({
        code: '23505',
        message:
          'duplicate key value violates unique constraint "trip_places_trip_google_place_id_key"',
      }),
    ).toBe('place_already_saved')
  })

  it('23514 vira dados inválidos', () => {
    expect(parsePlaceError({ code: '23514', message: 'violates check constraint' })).toBe(
      'invalid_data',
    )
  })

  it('42501 e place_immutable_field são recusa genérica de permissão', () => {
    expect(parsePlaceError({ code: '42501', message: 'permission denied for table' })).toBe(
      'not_allowed',
    )
    expect(parsePlaceError({ code: '42501', message: 'place_immutable_field' })).toBe('not_allowed')
  })

  it('mensagens desconhecidas, vazias ou ausentes viram unknown', () => {
    expect(parsePlaceError({ code: 'P0001', message: 'algo_novo' })).toBe('unknown')
    expect(parsePlaceError({})).toBe('unknown')
    expect(parsePlaceError(null)).toBe('unknown')
    expect(parsePlaceError(undefined)).toBe('unknown')
  })
})

describe('placeErrorMessage', () => {
  it('textos exigidos pelo produto', () => {
    expect(placeErrorMessage('server', 'place_already_saved')).toBe('Esse lugar já está na lista.')
    expect(placeErrorMessage('server', 'too_many_places')).toMatch(/500 lugares/)
  })

  const KEYS: readonly Exclude<PlaceErrorKey, 'unknown'>[] = [
    'place_already_saved',
    'too_many_places',
    'invalid_data',
    'not_allowed',
    'not_allowed_or_missing',
  ]

  it.each(KEYS)('%s tem mensagem própria, em pt-BR e sem o código cru', (key) => {
    const message = placeErrorMessage('server', key)
    expect(message.length).toBeGreaterThan(10)
    expect(message).not.toContain(key)
    expect(message).toBe(placeErrorMessage('network', key))
  })

  it('unknown diferencia rede de recusa do servidor', () => {
    expect(placeErrorMessage('network', 'unknown')).toMatch(/conexão/)
    expect(placeErrorMessage('server', 'unknown')).toMatch(/recusou/)
  })
})
