import { describe, expect, it } from 'vitest'

import { mapItineraryRow, type ItineraryItemView } from './itinerary-mapper'
import { planDayOrder } from './itinerary-reorder'
import {
  addMinutesToTime,
  describeTime,
  durationMinutes,
  formatDuration,
  hasTimeConflict,
  orderByTime,
} from './itinerary-time'

function view(id: string, startsAt: string | null, position: number, day = '2026-11-16') {
  const item: ItineraryItemView = mapItineraryRow({
    id,
    trip_id: 't',
    day,
    starts_at_time: startsAt,
    ends_at_time: null,
    title: id,
    kind: 'activity',
    kind_label: null,
    place_id: null,
    location_text: null,
    booking_ref: null,
    notes: null,
    position,
    created_at: '2026-11-01T10:00:00Z',
  })
  return item
}

describe('duração', () => {
  it('calcula minutos, inclusive na virada do dia', () => {
    expect(durationMinutes('15:00', '17:00')).toBe(120)
    expect(durationMinutes('09:00', '09:45')).toBe(45)
    expect(durationMinutes('22:00', '06:00')).toBe(480)
    expect(durationMinutes('23:00', '01:00')).toBe(120)
  })

  it('sem início, sem fim ou fim igual ao início: null', () => {
    expect(durationMinutes(null, '10:00')).toBeNull()
    expect(durationMinutes('10:00', null)).toBeNull()
    expect(durationMinutes('10:00', '10:00')).toBeNull()
  })

  it('formata curto', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(120)).toBe('2 h')
    expect(formatDuration(90)).toBe('1 h 30')
    expect(formatDuration(65)).toBe('1 h 05')
  })
})

describe('atalhos de duração', () => {
  it('soma ao início', () => {
    expect(addMinutesToTime('15:00', 120)).toEqual({ time: '17:00', nextDay: false })
    expect(addMinutesToTime('09:15', 30)).toEqual({ time: '09:45', nextDay: false })
  })

  it('vira o dia: 23:00 + 2 h = 01:00', () => {
    expect(addMinutesToTime('23:00', 120)).toEqual({ time: '01:00', nextDay: true })
    expect(addMinutesToTime('23:30', 30)).toEqual({ time: '00:00', nextDay: true })
  })

  it('início inválido: null', () => {
    expect(addMinutesToTime('', 60)).toBeNull()
    expect(addMinutesToTime('25:00', 60)).toBeNull()
  })
})

describe('describeTime', () => {
  it('sem horário', () => {
    expect(describeTime(null, null)).toMatchObject({ start: null, spoken: 'sem horário definido' })
  })

  it('só início', () => {
    expect(describeTime('15:00', null)).toMatchObject({
      start: '15:00',
      until: null,
      duration: null,
      spoken: 'às 15:00',
    })
  })

  it('intervalo, duração e dia seguinte', () => {
    expect(describeTime('15:00', '17:00')).toEqual({
      start: '15:00',
      until: 'até 17:00',
      nextDay: false,
      duration: '2 h',
      spoken: 'das 15:00 às 17:00',
    })
    expect(describeTime('22:00', '06:00')).toMatchObject({
      nextDay: true,
      spoken: 'das 22:00 às 06:00 do dia seguinte',
    })
  })
})

describe('orderByTime', () => {
  const list = (...entries: [string, string | null][]) =>
    entries.map(([id, startsAt]) => ({ id, startsAt }))

  it('ordena os com horário e mantém os sem horário no lugar', () => {
    expect(orderByTime(list(['a', '15:00'], ['b', null], ['c', '10:00'], ['d', null]))).toEqual([
      'c',
      'b',
      'a',
      'd',
    ])
  })

  it('é estável em empate e não muda o que já está certo', () => {
    expect(orderByTime(list(['a', '10:00'], ['b', '10:00'], ['c', null]))).toEqual(['a', 'b', 'c'])
  })

  it('só sem horário: ordem intacta', () => {
    expect(orderByTime(list(['a', null], ['b', null]))).toEqual(['a', 'b'])
  })

  it('detecta conflito só quando a ordem contraria os horários', () => {
    expect(hasTimeConflict(list(['a', '15:00'], ['b', '10:00']))).toBe(true)
    expect(hasTimeConflict(list(['a', '10:00'], ['b', null], ['c', '15:00']))).toBe(false)
    expect(hasTimeConflict(list(['a', null], ['b', '10:00']))).toBe(false)
  })
})

describe('planDayOrder', () => {
  const D = '2026-11-16'
  const day = [view('a', '09:00', 1), view('b', null, 2), view('c', '18:00', 3)]
  const unordered = [view('a', '18:00', 1), view('b', '09:00', 2), view('c', '12:00', 3)]

  it('item novo com horário entra antes do primeiro mais tarde', () => {
    expect(planDayOrder(day, { id: 'n', day: D, startsAt: '12:00' })).toEqual({
      day: D,
      ids: ['a', 'b', 'n', 'c'],
    })
  })

  it('item novo depois de todos, ou sem horário, fica onde o banco o pôs', () => {
    expect(planDayOrder(day, { id: 'n', day: D, startsAt: '20:00' })).toBeNull()
    expect(planDayOrder(day, { id: 'n', day: D, startsAt: null })).toBeNull()
  })

  it('empate de horário: o item salvo entra depois dos iguais', () => {
    expect(planDayOrder(day, { id: 'n', day: D, startsAt: '09:00' })).toEqual({
      day: D,
      ids: ['a', 'b', 'n', 'c'],
    })
  })

  it('item que mudou de horário é reencaixado e os outros não se mexem', () => {
    expect(planDayOrder(day, { id: 'c', day: D, startsAt: '07:00' })).toEqual({
      day: D,
      ids: ['c', 'a', 'b'],
    })
  })

  it('mudar o horário sem mudar a posição devolve null', () => {
    expect(planDayOrder(day, { id: 'a', day: D, startsAt: '10:00' })).toBeNull()
  })

  it('dia fora de ordem não é desfeito quando o horário e o dia não mudaram', () => {
    expect(planDayOrder(unordered, { id: 'b', day: D, startsAt: '09:00' })).toBeNull()
    expect(planDayOrder(unordered, { id: 'a', day: D, startsAt: '18:00' })).toBeNull()
  })

  it('dia fora de ordem: só o item salvo se move, os demais mantêm a ordem', () => {
    expect(planDayOrder(unordered, { id: 'n', day: D, startsAt: '10:00' })).toEqual({
      day: D,
      ids: ['n', 'a', 'b', 'c'],
    })
    expect(planDayOrder(unordered, { id: 'c', day: D, startsAt: '13:00' })).toEqual({
      day: D,
      ids: ['c', 'a', 'b'],
    })
  })

  it('apagar o horário não reordena', () => {
    expect(planDayOrder(day, { id: 'a', day: D, startsAt: null })).toBeNull()
  })

  it('troca de dia: o item entra no dia novo e se encaixa ali', () => {
    const other = [view('x', '14:00', 1, '2026-11-17'), view('y', '19:00', 2, '2026-11-17')]
    expect(
      planDayOrder([...day, ...other], { id: 'a', day: '2026-11-17', startsAt: '16:00' }),
    ).toEqual({ day: '2026-11-17', ids: ['x', 'a', 'y'] })
  })
})
