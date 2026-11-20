import { useOutletContext } from 'react-router'

import type { Trip } from './types'

export interface TripOutletContext {
  trip: Trip
  isExample: boolean
}

/** Viagem atual, fornecida pelo `TripLayout` às abas. */
export function useTripOutlet() {
  return useOutletContext<TripOutletContext>()
}
