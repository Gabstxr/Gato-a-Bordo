import { describe, expect, it } from 'vitest'

import { conflictingIds, findTimeConflicts, type TimedItem } from './itinerary-conflicts'

const DAY = '2026-12-11'

function item(
  id: string,
  startsAt: string | null,
  endsAt: string | null = null,
  day = DAY,
): TimedItem {
  return { id, title: id, day, startsAt, endsAt }
}

const MUSEU = item('museu', '09:00', '11:00')

describe('findTimeConflicts', () => {
  it('sobreposição parcial no mesmo dia conflita', () => {
    const novo = { id: null, day: DAY, startsAt: '10:30', endsAt: '12:00' }
    expect(findTimeConflicts(novo, [MUSEU]).map((i) => i.id)).toEqual(['museu'])
  })

  it('encostar não conflita (fim de um = início do outro)', () => {
    const novo = { id: null, day: DAY, startsAt: '11:00', endsAt: '12:00' }
    expect(findTimeConflicts(novo, [MUSEU])).toEqual([])
  })

  it('outro dia, sem horário ou o próprio item não conflitam', () => {
    const items = [item('outro-dia', '09:30', '10:00', '2026-12-12'), item('livre', null), MUSEU]
    expect(findTimeConflicts({ ...MUSEU }, items)).toEqual([])
    expect(findTimeConflicts({ id: null, day: DAY, startsAt: null, endsAt: null }, items)).toEqual(
      [],
    )
  })

  it('só com início: conflita se cair dentro de outro item ou no mesmo minuto', () => {
    expect(
      findTimeConflicts({ id: null, day: DAY, startsAt: '10:00', endsAt: null }, [MUSEU]),
    ).toHaveLength(1)
    const jantar = item('jantar', '20:00')
    expect(
      findTimeConflicts({ id: null, day: DAY, startsAt: '20:00', endsAt: null }, [jantar]),
    ).toHaveLength(1)
    expect(
      findTimeConflicts({ id: null, day: DAY, startsAt: '20:01', endsAt: null }, [jantar]),
    ).toEqual([])
  })

  it('item que vira a noite (fim antes do início) ocupa até o fim do dia', () => {
    const show = item('show', '22:00', '01:00')
    expect(
      findTimeConflicts({ id: null, day: DAY, startsAt: '23:30', endsAt: null }, [show]),
    ).toHaveLength(1)
  })

  it('devolve os conflitos em ordem de início', () => {
    const items = [item('b', '10:00', '10:30'), item('a', '09:15', '09:45')]
    const novo = { id: null, day: DAY, startsAt: '09:00', endsAt: '11:00' }
    expect(findTimeConflicts(novo, items).map((i) => i.id)).toEqual(['a', 'b'])
  })
})

describe('conflictingIds', () => {
  it('marca os dois lados de cada conflito', () => {
    const items = [MUSEU, item('cafe', '10:00', '10:30'), item('jantar', '20:00')]
    expect([...conflictingIds(items)].toSorted()).toEqual(['cafe', 'museu'])
  })
})
