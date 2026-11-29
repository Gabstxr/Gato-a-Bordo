import { daysBetween } from '@/lib/dates'

import type { Trip } from './types'

export type NextTripHeadline = { eyebrow: string; title: string }

/**
 * Título da seção da próxima viagem no Início: deixa claro quanto falta (ou que já começou),
 * em vez de um "Próxima viagem" que serviria para qualquer uma. `today` em `YYYY-MM-DD`.
 */
export function nextTripHeadline(trip: Trip, today: string): NextTripHeadline {
  const until = daysBetween(today, trip.startDate)
  const place = trip.destination
  if (until === null) return { eyebrow: 'Próxima viagem', title: place }
  if (until > 1) {
    return { eyebrow: 'Contagem regressiva', title: `Faltam ${String(until)} dias para ${place}` }
  }
  if (until === 1) return { eyebrow: 'Contagem regressiva', title: `Amanhã você vai para ${place}` }
  if (until === 0) return { eyebrow: 'É hoje', title: `Boa viagem para ${place}` }
  return { eyebrow: 'Em viagem', title: `Você está em ${place}` }
}
