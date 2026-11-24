import { describe, expect, it } from 'vitest'

import { getNextTrip } from './get-next-trip'
import type { Trip } from './types'

function trip(id: string, startDate: string, endDate: string): Trip {
  return {
    id,
    title: `Viagem ${id}`,
    destination: 'Destino',
    startDate,
    endDate,
    currency: 'BRL',
    budgetCents: null,
  }
}

describe('getNextTrip', () => {
  const today = '2027-05-05'

  it('retorna undefined sem viagens', () => {
    expect(getNextTrip([], today)).toBeUndefined()
  })

  it('ignora viagens que já terminaram', () => {
    expect(getNextTrip([trip('a', '2027-04-01', '2027-04-10')], today)).toBeUndefined()
  })

  it('considera a viagem em andamento, inclusive no último dia', () => {
    const ongoing = trip('a', '2027-05-01', '2027-05-05')
    expect(getNextTrip([ongoing], today)).toBe(ongoing)
  })

  it('escolhe a que começa primeiro, independentemente da ordem de entrada', () => {
    const later = trip('later', '2027-07-01', '2027-07-10')
    const sooner = trip('sooner', '2027-06-01', '2027-06-03')
    const past = trip('past', '2027-01-01', '2027-01-05')
    expect(getNextTrip([later, past, sooner], today)).toBe(sooner)
  })

  it('não altera o array recebido', () => {
    const trips = [trip('b', '2027-07-01', '2027-07-10'), trip('a', '2027-06-01', '2027-06-03')]
    const snapshot = trips.map((t) => t.id)
    getNextTrip(trips, today)
    expect(trips.map((t) => t.id)).toEqual(snapshot)
  })
})
