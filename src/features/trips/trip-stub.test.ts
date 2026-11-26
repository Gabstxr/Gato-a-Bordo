import { describe, expect, it } from 'vitest'

import { tripStub } from './trip-stub'
import type { Trip } from './types'

function trip(startDate: string, endDate: string): Trip {
  return {
    id: 't',
    title: 'Viagem',
    destination: 'Lisboa',
    startDate,
    endDate,
    currency: 'BRL',
    budgetCents: null,
  }
}

describe('tripStub', () => {
  it('conta os dias que faltam, no singular e no plural', () => {
    expect(tripStub(trip('2026-12-01', '2026-12-05'), '2026-11-26')).toEqual({
      top: 'faltam',
      value: '5',
      bottom: 'dias',
    })
    expect(tripStub(trip('2026-11-27', '2026-12-05'), '2026-11-26')).toEqual({
      top: 'falta',
      value: '1',
      bottom: 'dia',
    })
  })

  it('numera o dia da viagem em andamento (incluindo o primeiro e o último)', () => {
    const t = trip('2026-11-24', '2026-11-28')
    expect(tripStub(t, '2026-11-24')).toEqual({ top: 'dia', value: '1', bottom: 'de 5' })
    expect(tripStub(t, '2026-11-26')).toEqual({ top: 'dia', value: '3', bottom: 'de 5' })
    expect(tripStub(t, '2026-11-28')).toEqual({ top: 'dia', value: '5', bottom: 'de 5' })
  })

  it('mostra a duração de uma viagem que já passou', () => {
    expect(tripStub(trip('2026-11-01', '2026-11-08'), '2026-11-26')).toEqual({
      top: 'viagem de',
      value: '8',
      bottom: 'dias',
    })
  })

  it('devolve null com datas inválidas', () => {
    expect(tripStub(trip('x', 'y'), '2026-11-26')).toBeNull()
  })
})
