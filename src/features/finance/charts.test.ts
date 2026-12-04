import { describe, expect, it } from 'vitest'

import { computeBalancesFromStored } from './balances'
import {
  categoryBreakdown,
  largestRemainderPercents,
  personFlows,
  type ChartExpense,
} from './charts'
import { unwrap } from './test-helpers'

function expense(
  spentOn: string,
  amountCents: number,
  category: ChartExpense['category'] = 'outros',
  shares: ChartExpense['shares'] = [],
): ChartExpense {
  return { spentOn, amountCents, category, shares }
}

describe('largestRemainderPercents', () => {
  it('soma exatamente 100', () => {
    expect(largestRemainderPercents([1, 1, 1])).toEqual([34, 33, 33])
    expect(largestRemainderPercents([1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100)
  })
  it('lida com total zero', () => {
    expect(largestRemainderPercents([0, 0])).toEqual([0, 0])
    expect(largestRemainderPercents([])).toEqual([])
  })
})

describe('categoryBreakdown', () => {
  const list: ChartExpense[] = [
    expense('2026-11-01', 30000, 'alimentacao', [
      { userId: 'a', amountCents: 10000 },
      { userId: 'b', amountCents: 20000 },
    ]),
    expense('2026-11-02', 70000, 'hospedagem', [
      { userId: 'a', amountCents: 35000 },
      { userId: 'b', amountCents: 35000 },
    ]),
    expense('2026-11-03', 5000, 'alimentacao', [{ userId: 'b', amountCents: 5000 }]),
  ]

  it('agrupa, ordena do maior para o menor e traduz o nome', () => {
    const rows = categoryBreakdown(list, 'a', 'group')
    expect(rows.map((row) => [row.label, row.cents, row.percent])).toEqual([
      ['Hospedagem', 70000, 67],
      ['Alimentação', 35000, 33],
    ])
  })

  it('"minha parte" soma só as partes do usuário e omite categorias zeradas', () => {
    const rows = categoryBreakdown(list, 'a', 'mine')
    expect(rows.map((row) => [row.category, row.cents])).toEqual([
      ['hospedagem', 35000],
      ['alimentacao', 10000],
    ])
    expect(rows.reduce((sum, row) => sum + row.percent, 0)).toBe(100)
  })

  it('marca participação abaixo de 1%', () => {
    const rows = categoryBreakdown(
      [expense('2026-11-01', 100000, 'hospedagem'), expense('2026-11-01', 10, 'compras')],
      'a',
      'group',
    )
    expect(rows[1]?.belowOnePercent).toBe(true)
    expect(rows[0]?.belowOnePercent).toBe(false)
    expect(rows.reduce((sum, row) => sum + row.percent, 0)).toBe(100)
  })

  it('sem despesas devolve lista vazia', () => {
    expect(categoryBreakdown([], 'a', 'group')).toEqual([])
  })
})

describe('personFlows', () => {
  it('reaproveita pago e devido do motor, inclusive conta conjunta, sem olhar acertos', () => {
    const balances = unwrap(
      computeBalancesFromStored({
        members: ['a', 'b', 'c'],
        households: new Map([
          ['a', 'H'],
          ['b', 'H'],
        ]),
        expenses: [
          {
            id: 'e1',
            paidBy: 'a',
            paidByHouseholdId: 'H',
            amountCents: 10001,
            shares: [
              { userId: 'a', amountCents: 3000 },
              { userId: 'b', amountCents: 3000 },
              { userId: 'c', amountCents: 4001 },
            ],
          },
        ],
        settlements: [{ id: 's1', fromUserId: 'c', toUserId: 'a', amountCents: 999 }],
      }),
    )
    const flows = personFlows(balances)
    expect(flows.map((flow) => [flow.userId, flow.paidCents, flow.consumedCents])).toEqual([
      ['a', 5001, 3000],
      ['b', 5000, 3000],
      ['c', 0, 4001],
    ])
    expect(flows.map((flow) => flow.diffCents)).toEqual([2001, 2000, -4001])
    expect(flows.reduce((sum, flow) => sum + flow.diffCents, 0)).toBe(0)
  })

  it('omite quem não pagou nem consumiu; vazio sem despesas', () => {
    const balances = unwrap(
      computeBalancesFromStored({
        members: ['a', 'b'],
        households: new Map(),
        expenses: [],
        settlements: [],
      }),
    )
    expect(personFlows(balances)).toEqual([])
  })
})

describe('personFlows com pessoas fora do app', () => {
  it('a parte de fora conta como consumo de quem pagou; a diferença bate com o saldo', () => {
    const balances = unwrap(
      computeBalancesFromStored({
        members: ['a', 'b'],
        households: new Map(),
        expenses: [
          {
            id: 'e1',
            paidBy: 'a',
            paidByHouseholdId: null,
            amountCents: 30000,
            shares: [
              { userId: 'a', amountCents: 10000 },
              { userId: 'b', amountCents: 10000 },
            ],
            extraPeople: 1,
          },
        ],
        settlements: [],
      }),
    )
    const flows = personFlows(balances)
    expect(flows.map((f) => [f.userId, f.paidCents, f.consumedCents, f.diffCents])).toEqual([
      ['a', 30000, 20000, 10000],
      ['b', 0, 10000, -10000],
    ])
  })
})
