import { describe, expect, it } from 'vitest'

import type { SettlementView } from '@/features/finance/data/finance-api'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import { formatDateRange } from '@/lib/dates'

import {
  formatNights,
  OVERVIEW_DAY_LIMIT,
  pickOverviewTip,
  spentPerPersonCents,
  summarizeItinerary,
  tripTimeBadge,
  type TipInput,
} from './overview-data'

const TRIP = { startDate: '2027-07-01', endDate: '2027-07-10' }

function item(
  overrides: Partial<ItineraryItemView> & { id: string; day: string },
): ItineraryItemView {
  return {
    tripId: 't',
    startsAt: null,
    endsAt: null,
    title: overrides.id,
    kind: 'activity',
    kindLabel: null,
    placeId: null,
    locationText: null,
    bookingRef: null,
    notes: null,
    position: 1,
    createdAt: '2027-01-01T00:00:00Z',
    ...overrides,
  }
}

function pendingSettlement(id: string, toUserId: string): SettlementView {
  return {
    id,
    fromUserId: 'beto',
    toUserId,
    amountCents: 1000,
    pending: true,
    confirmedAt: null,
    paidAt: '2027-07-02',
    note: null,
    createdBy: 'beto',
    createdAt: '2027-07-02T10:00:00Z',
  }
}

describe('tripTimeBadge', () => {
  it('antes da viagem conta os dias e mostra o período', () => {
    expect(tripTimeBadge(TRIP, '2027-06-21')).toBe(
      `Faltam 10 dias · ${formatDateRange(TRIP.startDate, TRIP.endDate)}`,
    )
    expect(tripTimeBadge(TRIP, '2027-06-30')).toMatch(/^Falta 1 dia · /)
  })

  it('durante a viagem mostra o dia atual', () => {
    expect(tripTimeBadge(TRIP, '2027-07-01')).toBe('Dia 1 de 10')
    expect(tripTimeBadge(TRIP, '2027-07-10')).toBe('Dia 10 de 10')
  })

  it('depois da viagem, encerrada; datas inválidas, nada', () => {
    expect(tripTimeBadge(TRIP, '2027-07-11')).toBe('Viagem encerrada')
    expect(tripTimeBadge({ startDate: 'x', endDate: '2027-07-10' }, '2027-07-01')).toBeNull()
  })
})

describe('números', () => {
  it('noites = dias − 1', () => {
    expect(formatNights(1)).toBe('sem pernoite')
    expect(formatNights(2)).toBe('1 noite')
    expect(formatNights(10)).toBe('9 noites')
  })

  it('gasto por pessoa em centavos inteiros', () => {
    expect(spentPerPersonCents(10_000, 3)).toBe(3333)
    expect(Number.isInteger(spentPerPersonCents(10_001, 3))).toBe(true)
    expect(spentPerPersonCents(10_000, 0)).toBeNull()
  })
})

describe('summarizeItinerary', () => {
  it('limita dias e itens, marca conflito e ignora itens fora das datas', () => {
    const items = [
      item({ id: 'a', day: '2027-07-01', startsAt: '09:00', endsAt: '11:00', position: 1 }),
      item({ id: 'b', day: '2027-07-01', startsAt: '10:00', endsAt: '12:00', position: 2 }),
      item({ id: 'c', day: '2027-07-01', position: 3 }),
      item({ id: 'd', day: '2027-07-02' }),
      item({ id: 'fora', day: '2027-08-01' }),
    ]
    const result = summarizeItinerary(items, TRIP.startDate, TRIP.endDate, '2027-06-01')
    expect(result.days).toHaveLength(OVERVIEW_DAY_LIMIT)
    expect(result.moreDays).toBe(10 - OVERVIEW_DAY_LIMIT)
    expect(result.allDays).toHaveLength(10)
    const [first, second] = result.days
    expect(first?.items.map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(first?.moreItems).toBe(1)
    expect(first?.hasConflict).toBe(true)
    expect(second?.hasConflict).toBe(false)
  })

  it('antes e depois da viagem, os primeiros dias; durante, a partir de hoje', () => {
    const shownDays = (today: string) =>
      summarizeItinerary([], TRIP.startDate, TRIP.endDate, today).days.map((day) => day.number)
    expect(shownDays('2027-06-01')).toEqual([1, 2])
    expect(shownDays('2027-07-04')).toEqual([4, 5])
    expect(shownDays('2027-07-10')).toEqual([9, 10])
    expect(shownDays('2027-08-01')).toEqual([1, 2])
    expect(summarizeItinerary([], TRIP.startDate, TRIP.startDate, TRIP.startDate)).toMatchObject({
      moreDays: 0,
    })
  })
})

describe('pickOverviewTip', () => {
  const days = summarizeItinerary(
    [item({ id: 'a', day: '2027-07-01' })],
    TRIP.startDate,
    TRIP.endDate,
    '2027-07-01',
  ).allDays
  const base: TipInput = {
    today: '2027-07-01',
    days,
    pending: [],
    meId: 'ana',
    canEdit: true,
    totalSpentCents: 0,
    budgetCents: 100_000,
  }

  it('prioriza o primeiro dia vazio de hoje em diante', () => {
    expect(
      pickOverviewTip({
        ...base,
        pending: [pendingSettlement('s', 'ana')],
        totalSpentCents: 99_000,
      }),
    ).toEqual({ kind: 'empty-day', day: '2027-07-02', number: 2, count: 9 })
  })

  it('quem só lê não recebe a dica de planejar o dia', () => {
    expect(pickOverviewTip({ ...base, canEdit: false, totalSpentCents: 99_000 })).toEqual({
      kind: 'budget',
      percent: 99,
      over: false,
    })
  })

  it('dias vazios no passado não contam', () => {
    expect(pickOverviewTip({ ...base, today: '2027-07-11' })).toBeNull()
  })

  it('depois, pagamentos aguardando confirmação (contando os que dependem de mim)', () => {
    expect(
      pickOverviewTip({
        ...base,
        today: '2027-07-11',
        pending: [pendingSettlement('s1', 'ana'), pendingSettlement('s2', 'caio')],
        totalSpentCents: 99_000,
      }),
    ).toEqual({ kind: 'pending', count: 2, awaitingMe: 1 })
  })

  it('por último, orçamento acima de 90% (90% exato não conta)', () => {
    const after = { ...base, today: '2027-07-11' }
    expect(pickOverviewTip({ ...after, totalSpentCents: 90_000 })).toBeNull()
    expect(pickOverviewTip({ ...after, totalSpentCents: 90_001 })).toEqual({
      kind: 'budget',
      percent: 90,
      over: false,
    })
    expect(pickOverviewTip({ ...after, totalSpentCents: 100_001 })).toEqual({
      kind: 'budget',
      percent: 100,
      over: true,
    })
    expect(pickOverviewTip({ ...after, totalSpentCents: 90_001, budgetCents: null })).toBeNull()
  })

  it('espera o que ainda carrega e pula o que falhou', () => {
    expect(pickOverviewTip({ ...base, days: undefined })).toBeNull()
    expect(pickOverviewTip({ ...base, days: null, pending: undefined })).toBeNull()
    expect(
      pickOverviewTip({ ...base, days: null, pending: null, totalSpentCents: 95_000 }),
    ).toEqual({ kind: 'budget', percent: 95, over: false })
  })
})
