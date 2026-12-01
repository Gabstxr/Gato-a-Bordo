import { describe, expect, it } from 'vitest'

import {
  compareEntriesInDay,
  filterJournal,
  groupJournalByDay,
  tripDayNumber,
} from './group-journal'
import type { JournalEntryView } from './journal-mapper'

function entry(overrides: Partial<JournalEntryView> & { id: string }): JournalEntryView {
  return {
    tripId: 't',
    day: '2026-11-16',
    title: null,
    body: 'texto',
    photoPaths: [],
    createdBy: 'u1',
    createdAt: '2026-11-16T10:00:00Z',
    ...overrides,
  }
}

describe('tripDayNumber', () => {
  it('conta a partir de 1 dentro das datas', () => {
    expect(tripDayNumber('2026-11-16', '2026-11-16', '2026-11-18')).toBe(1)
    expect(tripDayNumber('2026-11-18', '2026-11-16', '2026-11-18')).toBe(3)
  })

  it('fora das datas ou inválido não tem número', () => {
    expect(tripDayNumber('2026-11-15', '2026-11-16', '2026-11-18')).toBeNull()
    expect(tripDayNumber('2026-11-19', '2026-11-16', '2026-11-18')).toBeNull()
    expect(tripDayNumber('lixo', '2026-11-16', '2026-11-18')).toBeNull()
  })
})

describe('groupJournalByDay', () => {
  it('dias em ordem de data (Dia 1 primeiro), com o número do dia da viagem', () => {
    const groups = groupJournalByDay(
      [
        entry({ id: 'a', day: '2026-11-16' }),
        entry({ id: 'b', day: '2026-11-18' }),
        entry({ id: 'c', day: '2026-12-01' }),
        entry({ id: 'd', day: '2026-11-17' }),
      ],
      '2026-11-16',
      '2026-11-18',
    )
    expect(groups.map((group) => [group.day, group.number])).toEqual([
      ['2026-11-16', 1],
      ['2026-11-17', 2],
      ['2026-11-18', 3],
      ['2026-12-01', null],
    ])
  })

  it('dentro do dia, da mais antiga para a mais nova, com desempate por id', () => {
    const [group] = groupJournalByDay(
      [
        entry({ id: 'z', createdAt: '2026-11-16T12:00:00Z' }),
        entry({ id: 'b', createdAt: '2026-11-16T08:00:00Z' }),
        entry({ id: 'a', createdAt: '2026-11-16T08:00:00Z' }),
      ],
      '2026-11-16',
      '2026-11-18',
    )
    expect(group?.entries.map((item) => item.id)).toEqual(['a', 'b', 'z'])
  })

  it('lista vazia não gera grupos e não altera a entrada', () => {
    expect(groupJournalByDay([], '2026-11-16', '2026-11-18')).toEqual([])
    const input = [entry({ id: 'b', createdAt: '2026-11-16T12:00:00Z' }), entry({ id: 'a' })]
    groupJournalByDay(input, '2026-11-16', '2026-11-18')
    expect(input.map((item) => item.id)).toEqual(['b', 'a'])
  })
})

describe('filterJournal', () => {
  const entries = [entry({ id: 'a', createdBy: 'u1' }), entry({ id: 'b', createdBy: 'u2' })]

  it('"mine" deixa só as do usuário; "all" deixa tudo', () => {
    expect(filterJournal(entries, 'mine', 'u1').map((item) => item.id)).toEqual(['a'])
    expect(filterJournal(entries, 'all', 'u1')).toHaveLength(2)
  })

  it('autor apagado (null) não é "minha"', () => {
    expect(filterJournal([entry({ id: 'x', createdBy: null })], 'mine', 'u1')).toEqual([])
  })
})

describe('compareEntriesInDay', () => {
  it('ordena por data de criação', () => {
    const early = entry({ id: 'a', createdAt: '2026-11-16T08:00:00Z' })
    const late = entry({ id: 'b', createdAt: '2026-11-16T09:00:00Z' })
    expect(compareEntriesInDay(early, late)).toBeLessThan(0)
    expect(compareEntriesInDay(late, early)).toBeGreaterThan(0)
  })
})
