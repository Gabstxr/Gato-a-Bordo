import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DayGroup } from './itinerary-days'
import type { ItineraryItemView } from './itinerary-mapper'
import { defaultOpenDays, readOpenDays, writeOpenDays } from './itinerary-open-days'

function group(day: string, count: number): DayGroup {
  const items = Array.from({ length: count }, (_, index): ItineraryItemView => ({
    id: `${day}-${String(index)}`,
    tripId: 't1',
    day,
    startsAt: null,
    endsAt: null,
    title: 'Item',
    kind: 'activity',
    kindLabel: null,
    placeId: null,
    locationText: null,
    bookingRef: null,
    notes: null,
    position: index + 1,
    createdAt: '2026-11-01T10:00:00Z',
  }))
  return { day, number: 1, items }
}

const DAYS = [group('2026-11-16', 0), group('2026-11-17', 2), group('2026-11-18', 1)]

afterEach(() => {
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('defaultOpenDays', () => {
  it('abre só o dia de hoje quando a viagem está em andamento', () => {
    expect(defaultOpenDays(DAYS, '2026-11-18')).toEqual(['2026-11-18'])
    expect(defaultOpenDays(DAYS, '2026-11-16')).toEqual(['2026-11-16'])
  })

  it('fora das datas, abre o primeiro dia com itens', () => {
    expect(defaultOpenDays(DAYS, '2026-10-01')).toEqual(['2026-11-17'])
    expect(defaultOpenDays(DAYS, '2027-01-01')).toEqual(['2026-11-17'])
  })

  it('sem nenhum item nos dias, não abre nada', () => {
    expect(defaultOpenDays([group('2026-11-16', 0)], '2026-10-01')).toEqual([])
  })
})

describe('readOpenDays / writeOpenDays', () => {
  it('devolve null quando não há nada guardado', () => {
    expect(readOpenDays('t1')).toBeNull()
  })

  it('guarda por viagem e lê de volta', () => {
    writeOpenDays('t1', ['2026-11-17'])
    writeOpenDays('t2', [])
    expect(readOpenDays('t1')).toEqual(['2026-11-17'])
    expect(readOpenDays('t2')).toEqual([])
  })

  it('ignora conteúdo corrompido ou de tipo errado', () => {
    window.sessionStorage.setItem('tripbook-roteiro-dias:t1', '{nao-json')
    expect(readOpenDays('t1')).toBeNull()
    window.sessionStorage.setItem('tripbook-roteiro-dias:t1', '{"a":1}')
    expect(readOpenDays('t1')).toBeNull()
    window.sessionStorage.setItem('tripbook-roteiro-dias:t1', '["2026-11-17", 3, null]')
    expect(readOpenDays('t1')).toEqual(['2026-11-17'])
  })

  it('não quebra quando o armazenamento lança erro', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('cheio')
    })
    expect(readOpenDays('t1')).toBeNull()
    expect(() => {
      writeOpenDays('t1', ['2026-11-17'])
    }).not.toThrow()
  })
})
