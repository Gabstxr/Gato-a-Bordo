import type { Trip } from './types'

/** Próxima viagem (em andamento ou futura) a partir de `today` (`YYYY-MM-DD`). */
export function getNextTrip(trips: readonly Trip[], today: string): Trip | undefined {
  return trips
    .filter((trip) => trip.endDate >= today)
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate))[0]
}
