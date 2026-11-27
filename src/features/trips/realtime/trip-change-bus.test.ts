import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  COALESCE_MAX_MS,
  COALESCE_MS,
  emitTripChange,
  subscribeTripTables,
} from './trip-change-bus'

const TRIP = 'trip-1'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('trip-change-bus', () => {
  it('só avisa quem escuta a tabela que mudou', () => {
    const finance = vi.fn()
    const places = vi.fn()
    const offFinance = subscribeTripTables(TRIP, ['expenses'], finance)
    const offPlaces = subscribeTripTables(TRIP, ['trip_places'], places)

    emitTripChange(TRIP, 'expenses')
    vi.advanceTimersByTime(COALESCE_MS)

    expect(finance).toHaveBeenCalledTimes(1)
    expect(places).not.toHaveBeenCalled()
    offFinance()
    offPlaces()
  })

  it('ignora outras viagens e tabelas desconhecidas', () => {
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    emitTripChange('outra', 'expenses')
    emitTripChange(TRIP, 'tabela_que_ninguem_ouve')
    vi.advanceTimersByTime(COALESCE_MAX_MS)
    expect(callback).not.toHaveBeenCalled()
    off()
  })

  it('junta uma rajada numa única chamada', () => {
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['itinerary_items'], callback)
    for (let i = 0; i < 6; i += 1) {
      emitTripChange(TRIP, 'itinerary_items')
      vi.advanceTimersByTime(100)
    }
    expect(callback).not.toHaveBeenCalled()
    vi.advanceTimersByTime(COALESCE_MS)
    expect(callback).toHaveBeenCalledTimes(1)
    off()
  })

  it('uma rajada longa não adia a recarga para sempre', () => {
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    for (let elapsed = 0; elapsed < COALESCE_MAX_MS + 300; elapsed += 100) {
      emitTripChange(TRIP, 'expenses')
      vi.advanceTimersByTime(100)
    }
    expect(callback).toHaveBeenCalled()
    off()
  })

  it('a recarga geral (null) atinge todos os assinantes da viagem', () => {
    const a = vi.fn()
    const b = vi.fn()
    const offA = subscribeTripTables(TRIP, ['expenses'], a)
    const offB = subscribeTripTables(TRIP, ['trip_places'], b)
    emitTripChange(TRIP, null)
    vi.advanceTimersByTime(COALESCE_MS)
    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    offA()
    offB()
  })

  it('cancelar descarta a chamada pendente', () => {
    const callback = vi.fn()
    const off = subscribeTripTables(TRIP, ['expenses'], callback)
    emitTripChange(TRIP, 'expenses')
    off()
    vi.advanceTimersByTime(COALESCE_MAX_MS)
    expect(callback).not.toHaveBeenCalled()
  })
})
