import { describe, expect, it } from 'vitest'

import { nextTripHeadline } from './next-trip-headline'
import type { Trip } from './types'

function trip(startDate: string, endDate = '2027-12-20'): Trip {
  return {
    id: 't',
    title: 'Férias',
    destination: 'Pipa, Tibau do Sul, RN',
    startDate,
    endDate,
    currency: 'BRL',
    budgetCents: null,
  }
}

const TODAY = '2026-11-29'

describe('nextTripHeadline', () => {
  it('até 30 dias: "Viagem se aproximando", com os dias que faltam no rótulo', () => {
    expect(nextTripHeadline(trip('2026-12-11'), TODAY)).toEqual({
      eyebrow: 'Faltam 12 dias',
      title: 'Viagem se aproximando',
    })
    expect(nextTripHeadline(trip('2026-12-29'), TODAY).title).toBe('Viagem se aproximando')
  })

  it('mais de 30 dias: "Próxima viagem", ainda com a contagem', () => {
    expect(nextTripHeadline(trip('2026-12-30'), TODAY)).toEqual({
      eyebrow: 'Faltam 31 dias',
      title: 'Próxima viagem',
    })
  })

  it('véspera, dia da partida e viagem em andamento', () => {
    expect(nextTripHeadline(trip('2026-11-30'), TODAY)).toEqual({
      eyebrow: 'É amanhã',
      title: 'Viagem se aproximando',
    })
    expect(nextTripHeadline(trip('2026-11-29'), TODAY)).toEqual({
      eyebrow: 'É hoje',
      title: 'Boa viagem!',
    })
    expect(nextTripHeadline(trip('2026-11-20'), TODAY)).toEqual({
      eyebrow: 'Agora',
      title: 'Você está viajando',
    })
  })

  it('data inválida: título neutro', () => {
    expect(nextTripHeadline(trip('ontem'), TODAY).title).toBe('Sua próxima viagem')
  })
})
