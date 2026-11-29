import { daysBetween } from '@/lib/dates'

import type { Trip } from './types'

export type NextTripHeadline = { eyebrow: string; title: string }

/** Até quantos dias antes a viagem conta como "se aproximando". */
const APPROACHING_DAYS = 30

/**
 * Título da seção da próxima viagem no Início: "Viagem se aproximando", com quanto falta no
 * rótulo de cima. O destino fica no cartão logo abaixo. `today` em `YYYY-MM-DD`.
 */
export function nextTripHeadline(trip: Trip, today: string): NextTripHeadline {
  const until = daysBetween(today, trip.startDate)
  if (until === null) return { eyebrow: 'Agenda', title: 'Sua próxima viagem' }
  if (until > 1) {
    return {
      eyebrow: `Faltam ${String(until)} dias`,
      title: until <= APPROACHING_DAYS ? 'Viagem se aproximando' : 'Próxima viagem',
    }
  }
  if (until === 1) return { eyebrow: 'É amanhã', title: 'Viagem se aproximando' }
  if (until === 0) return { eyebrow: 'É hoje', title: 'Boa viagem!' }
  return { eyebrow: 'Agora', title: 'Você está viajando' }
}
