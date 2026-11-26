import { daysBetween, tripDurationDays } from '@/lib/dates'

import type { Trip } from './types'

export type StubInfo = { top: string; value: string; bottom: string }

/**
 * Canhoto do bilhete, calculado só das datas da viagem: contagem regressiva, dia atual da
 * viagem em andamento ou duração de uma viagem que já passou. `null` se as datas forem inválidas.
 */
export function tripStub(trip: Trip, today: string): StubInfo | null {
  const days = tripDurationDays(trip.startDate, trip.endDate)
  const until = daysBetween(today, trip.startDate)
  if (days === null || until === null) return null
  if (until > 0) {
    return until === 1
      ? { top: 'falta', value: '1', bottom: 'dia' }
      : { top: 'faltam', value: String(until), bottom: 'dias' }
  }
  const sinceStart = daysBetween(trip.startDate, today)
  if (sinceStart !== null && sinceStart < days) {
    return { top: 'dia', value: String(sinceStart + 1), bottom: `de ${String(days)}` }
  }
  return { top: 'viagem de', value: String(days), bottom: days === 1 ? 'dia' : 'dias' }
}
