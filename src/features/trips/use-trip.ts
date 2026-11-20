import { EXAMPLE_TRIP, EXAMPLE_TRIP_ID } from './example-trip'
import type { Trip } from './types'
import { useTrips } from './use-trips'

type Retry = { retry: () => void }

export type UseTripResult =
  | (Retry & { status: 'loading'; trip: undefined; isExample: false })
  | (Retry & { status: 'error'; trip: undefined; isExample: false })
  | (Retry & { status: 'not-found'; trip: undefined; isExample: false })
  | (Retry & { status: 'ready'; trip: Trip; isExample: boolean })

/** Uma viagem pelo id da rota. `exemplo` devolve a viagem de pré-visualização. */
export function useTrip(tripId: string | undefined): UseTripResult {
  const { trips, status, retry } = useTrips()

  if (tripId === EXAMPLE_TRIP_ID) {
    return { status: 'ready', trip: EXAMPLE_TRIP, isExample: true, retry }
  }
  if (status === 'loading') return { status, trip: undefined, isExample: false, retry }
  if (status === 'error') return { status, trip: undefined, isExample: false, retry }

  const trip = trips.find((item) => item.id === tripId)
  return trip
    ? { status: 'ready', trip, isExample: false, retry }
    : { status: 'not-found', trip: undefined, isExample: false, retry }
}
