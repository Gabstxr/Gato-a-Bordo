import { describe, expect, it } from 'vitest'

import {
  buildTripDays,
  compareItems,
  endsNextDay,
  formatDayHeading,
  formatDayNumeric,
  formatDayOption,
  formatTimeLabel,
  groupItinerary,
  moveItemIds,
} from './itinerary-days'
import { mapItineraryRow, type ItineraryItemView, type ItineraryRow } from './itinerary-mapper'

function item(overrides: Partial<ItineraryItemView> & { id: string }): ItineraryItemView {
  return {
    tripId: 't1',
    day: '2026-11-16',
    startsAt: null,
    endsAt: null,
    title: 'Item',
    kind: 'activity',
    placeId: null,
    locationText: null,
    bookingRef: null,
    notes: null,
    position: 1,
    createdAt: '2026-11-01T10:00:00Z',
    ...overrides,
  }
}

describe('buildTripDays', () => {
  it('lista os dias de início a fim, numerados', () => {
    expect(buildTripDays('2026-11-29', '2026-12-02')).toEqual([
      { day: '2026-11-29', number: 1 },
      { day: '2026-11-30', number: 2 },
      { day: '2026-12-01', number: 3 },
      { day: '2026-12-02', number: 4 },
    ])
  })

  it('um dia só, virada de ano e ano bissexto', () => {
    expect(buildTripDays('2026-11-16', '2026-11-16')).toHaveLength(1)
    expect(buildTripDays('2026-12-31', '2027-01-01').map((d) => d.day)).toEqual([
      '2026-12-31',
      '2027-01-01',
    ])
    expect(buildTripDays('2028-02-28', '2028-03-01').map((d) => d.day)).toEqual([
      '2028-02-28',
      '2028-02-29',
      '2028-03-01',
    ])
  })

  it('datas inválidas ou fim antes do início dão lista vazia', () => {
    expect(buildTripDays('2026-11-16', '2026-11-15')).toEqual([])
    expect(buildTripDays('lixo', '2026-11-15')).toEqual([])
  })
})

describe('groupItinerary', () => {
  it('inclui dias vazios e ordena por position, created_at e id', () => {
    const items = [
      item({ id: 'c', day: '2026-11-17', position: 2 }),
      item({ id: 'b', day: '2026-11-17', position: 1, createdAt: '2026-11-02T10:00:00Z' }),
      item({ id: 'a', day: '2026-11-17', position: 1, createdAt: '2026-11-01T10:00:00Z' }),
      item({ id: 'e', day: '2026-11-17', position: 3, createdAt: '2026-11-01T10:00:00Z' }),
      item({ id: 'd', day: '2026-11-17', position: 3, createdAt: '2026-11-01T10:00:00Z' }),
    ]
    const { days, outside } = groupItinerary(items, '2026-11-16', '2026-11-18')
    expect(days.map((d) => d.day)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18'])
    expect(days.map((d) => d.items.length)).toEqual([0, 5, 0])
    expect(days[1]?.items.map((i) => i.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(outside).toEqual([])
  })

  it('itens fora das datas vão para `outside`, agrupados por dia e em ordem', () => {
    const items = [
      item({ id: 'x', day: '2026-12-10' }),
      item({ id: 'y', day: '2026-11-01' }),
      item({ id: 'z', day: '2026-12-10', position: 2 }),
      item({ id: 'ok', day: '2026-11-16' }),
    ]
    const { days, outside } = groupItinerary(items, '2026-11-16', '2026-11-17')
    expect(days[0]?.items.map((i) => i.id)).toEqual(['ok'])
    expect(outside.map((g) => g.day)).toEqual(['2026-11-01', '2026-12-10'])
    expect(outside[1]?.items.map((i) => i.id)).toEqual(['x', 'z'])
    expect(outside[0]?.number).toBeNull()
  })
})

describe('compareItems', () => {
  it('desempata por id quando position e created_at são iguais', () => {
    expect(compareItems(item({ id: 'a' }), item({ id: 'b' }))).toBeLessThan(0)
    expect(compareItems(item({ id: 'b' }), item({ id: 'a' }))).toBeGreaterThan(0)
    expect(compareItems(item({ id: 'a' }), item({ id: 'a' }))).toBe(0)
  })
})

describe('moveItemIds', () => {
  const ids = ['a', 'b', 'c']

  it('troca com o vizinho', () => {
    expect(moveItemIds(ids, 'b', 'up')).toEqual(['b', 'a', 'c'])
    expect(moveItemIds(ids, 'b', 'down')).toEqual(['a', 'c', 'b'])
  })

  it('nas pontas ou com id desconhecido devolve null e não muda a lista', () => {
    expect(moveItemIds(ids, 'a', 'up')).toBeNull()
    expect(moveItemIds(ids, 'c', 'down')).toBeNull()
    expect(moveItemIds(ids, 'z', 'up')).toBeNull()
    expect(ids).toEqual(['a', 'b', 'c'])
  })
})

describe('horas', () => {
  it('formata sem horário, só início e intervalo', () => {
    expect(formatTimeLabel(null, null)).toEqual({ text: 'Sem horário', nextDay: false })
    expect(formatTimeLabel('09:00', null)).toEqual({ text: '09:00', nextDay: false })
    expect(formatTimeLabel('09:00', '10:30')).toEqual({ text: '09:00 – 10:30', nextDay: false })
  })

  it('fim menor que o início termina no dia seguinte (+1 dia)', () => {
    expect(formatTimeLabel('22:30', '06:15')).toEqual({ text: '22:30 – 06:15', nextDay: true })
    expect(endsNextDay('22:30', '06:15')).toBe(true)
    expect(endsNextDay('09:00', '09:00')).toBe(false)
    expect(endsNextDay(null, '06:15')).toBe(false)
  })

  it('o mapper corta os segundos de HH:MM:SS', () => {
    const row: ItineraryRow = {
      id: 'i',
      trip_id: 't',
      day: '2026-11-16',
      starts_at_time: '09:30:00',
      ends_at_time: '11:00:00',
      title: 'x',
      kind: 'meal',
      place_id: null,
      location_text: null,
      booking_ref: null,
      notes: null,
      position: 1,
      created_at: '2026-11-01T10:00:00Z',
    }
    const view = mapItineraryRow(row)
    expect(view.startsAt).toBe('09:30')
    expect(view.endsAt).toBe('11:00')
    expect(
      mapItineraryRow({ ...row, starts_at_time: null, ends_at_time: null }).startsAt,
    ).toBeNull()
    expect(mapItineraryRow({ ...row, kind: 'futuro' }).kind).toBe('other')
  })
})

describe('datas', () => {
  it('cabeçalho do dia, sem deslocar por fuso', () => {
    expect(formatDayHeading('2026-11-20', 1)).toBe('Dia 1 · sex., 20 de nov.')
    expect(formatDayHeading('2026-12-01', 12)).toBe('Dia 12 · ter., 1 de dez.')
    expect(formatDayHeading('2026-11-20', null)).toMatch(/sex\., 20 de nov\.( de)? 2026/)
  })

  it('rótulos numéricos', () => {
    expect(formatDayOption('2026-11-16', 1)).toBe('Dia 1 · 16/11')
    expect(formatDayNumeric('2026-11-16')).toBe('16/11/2026')
  })
})
