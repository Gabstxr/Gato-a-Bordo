import { describe, expect, it } from 'vitest'

import { nextTripHeadline } from './next-trip-headline'
import type { Trip } from './types'

function trip(startDate: string, endDate = '2026-12-20'): Trip {
  return {
    id: 't',
    title: 'Férias',
    destination: 'Lisboa',
    startDate,
    endDate,
    currency: 'BRL',
    budgetCents: null,
  }
}

const TODAY = '2026-11-29'

describe('nextTripHeadline', () => {
  it('conta os dias que faltam, com o destino', () => {
    expect(nextTripHeadline(trip('2026-12-11'), TODAY)).toEqual({
      eyebrow: 'Contagem regressiva',
      title: 'Faltam 12 dias para Lisboa',
    })
  })

  it('véspera, dia da partida e viagem em andamento', () => {
    expect(nextTripHeadline(trip('2026-11-30'), TODAY).title).toBe('Amanhã você vai para Lisboa')
    expect(nextTripHeadline(trip('2026-11-29'), TODAY)).toEqual({
      eyebrow: 'É hoje',
      title: 'Boa viagem para Lisboa',
    })
    expect(nextTripHeadline(trip('2026-11-20'), TODAY)).toEqual({
      eyebrow: 'Em viagem',
      title: 'Você está em Lisboa',
    })
  })

  it('data inválida: só o destino', () => {
    expect(nextTripHeadline(trip('ontem'), TODAY)).toEqual({
      eyebrow: 'Próxima viagem',
      title: 'Lisboa',
    })
  })
})
