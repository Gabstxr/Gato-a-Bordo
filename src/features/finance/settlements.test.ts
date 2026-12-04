import { describe, expect, it } from 'vitest'
import { householdBalances } from './households'
import {
  chunkSettlementAmount,
  suggestHouseholdSettlements,
  suggestSettlements,
} from './settlements'
import { MAX_CENTS } from './cents'
import { computeBalancesByResplit, person, unwrap } from './test-helpers'
import type { Expense, PersonBalance } from './types'

function balance(userId: string, balanceCents: number): PersonBalance {
  return {
    userId,
    paidCents: 0,
    owedCents: 0,
    outsideCents: 0,
    settlementsReceivedCents: 0,
    settlementsPaidCents: 0,
    balanceCents,
  }
}

describe('suggestSettlements', () => {
  it('uma dívida simples vira uma transferência', () => {
    expect(unwrap(suggestSettlements([balance('a', 500), balance('b', -500)]))).toEqual([
      { fromUserId: 'b', toUserId: 'a', amountCents: 500 },
    ])
  })

  it('sem saldos pendentes não sugere nada', () => {
    expect(unwrap(suggestSettlements([balance('a', 0), balance('b', 0)]))).toEqual([])
    expect(unwrap(suggestSettlements([]))).toEqual([])
  })

  it('guloso: maior devedor paga ao maior credor', () => {
    const result = unwrap(
      suggestSettlements([
        balance('a', 700),
        balance('b', 300),
        balance('c', -600),
        balance('d', -400),
      ]),
    )
    expect(result).toEqual([
      { fromUserId: 'c', toUserId: 'a', amountCents: 600 },
      { fromUserId: 'd', toUserId: 'b', amountCents: 300 },
      { fromUserId: 'd', toUserId: 'a', amountCents: 100 },
    ])
  })

  it('empates são resolvidos por id, não pela ordem de entrada', () => {
    const entries = [balance('c', -100), balance('d', 100), balance('b', -100), balance('a', 100)]
    const expected = [
      { fromUserId: 'b', toUserId: 'a', amountCents: 100 },
      { fromUserId: 'c', toUserId: 'd', amountCents: 100 },
    ]
    expect(unwrap(suggestSettlements(entries))).toEqual(expected)
    expect(unwrap(suggestSettlements([...entries].reverse()))).toEqual(expected)
  })

  it('soma dos saldos diferente de zero é erro tipado', () => {
    expect(suggestSettlements([balance('a', 100), balance('b', -50)])).toEqual({
      ok: false,
      error: { type: 'unbalanced', sumCents: '50' },
    })
  })

  it('saldo não inteiro ou inseguro é rejeitado', () => {
    expect(suggestSettlements([balance('a', 1.5), balance('b', -1.5)])).toEqual({
      ok: false,
      error: { type: 'invalid_balance', id: 'a', value: 1.5 },
    })
    expect(suggestSettlements([balance('a', 2 ** 60), balance('b', -(2 ** 60))]).ok).toBe(false)
  })
})

describe('núcleos', () => {
  const households = new Map([
    ['a', 'h1'],
    ['b', 'h1'],
  ])
  const members = ['a', 'b', 'c', 'd']

  function balancesFor(expenses: Expense[]) {
    return unwrap(computeBalancesByResplit({ expenses, settlements: [], members, households }))
  }

  it('saldo do núcleo é a soma dos saldos dos membros; pessoa sem núcleo é unidade própria', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'c',
      amountCents: 40000,
      splitMode: 'equal',
      participants: ['a', 'b', 'c', 'd'].map(person),
    }
    const units = unwrap(householdBalances(balancesFor([expense]), households))
    expect(units.map((u) => [u.key, u.balanceCents])).toEqual([
      ['household:h1', -20000],
      ['person:c', 30000],
      ['person:d', -10000],
    ])
    expect(units[0]?.memberIds).toEqual(['a', 'b'])
    expect(units[0]?.householdId).toBe('h1')
    expect(units[1]?.householdId).toBeNull()
  })

  it('consolidado: o casal paga como unidade (por pessoa seriam duas transferências)', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'c',
      amountCents: 30000,
      splitMode: 'equal',
      participants: ['a', 'b', 'c'].map(person),
    }
    const balances = balancesFor([expense])
    expect(unwrap(suggestSettlements(balances))).toEqual([
      { fromUserId: 'a', toUserId: 'c', amountCents: 10000 },
      { fromUserId: 'b', toUserId: 'c', amountCents: 10000 },
    ])
    const consolidated = unwrap(suggestHouseholdSettlements(balances, households))
    expect(consolidated).toHaveLength(1)
    expect(consolidated[0]).toMatchObject({
      from: { key: 'household:h1', householdId: 'h1', memberIds: ['a', 'b'] },
      to: { key: 'person:c', householdId: null, memberIds: ['c'] },
      amountCents: 20000,
    })
  })

  it('dentro do casal não há transferência: saldos opostos se compensam', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'a',
      amountCents: 10000,
      splitMode: 'equal',
      participants: ['a', 'b'].map(person),
    }
    const balances = balancesFor([expense])
    expect(unwrap(suggestSettlements(balances))).toEqual([
      { fromUserId: 'b', toUserId: 'a', amountCents: 5000 },
    ])
    expect(unwrap(suggestHouseholdSettlements(balances, households))).toEqual([])
  })

  it('soma diferente de zero também é erro na visão consolidada', () => {
    const result = suggestHouseholdSettlements([balance('a', 100), balance('b', 50)], households)
    expect(result).toEqual({ ok: false, error: { type: 'unbalanced', sumCents: '150' } })
  })
})

describe('ids únicos', () => {
  it('suggestSettlements rejeita a mesma pessoa duas vezes, mesmo com soma zero', () => {
    expect(suggestSettlements([balance('a', 100), balance('a', -100)])).toEqual({
      ok: false,
      error: { type: 'duplicate_id', id: 'a' },
    })
  })

  it('householdBalances e a visão consolidada rejeitam pessoa repetida', () => {
    const balances = [balance('a', 100), balance('b', -100), balance('a', 0)]
    expect(householdBalances(balances, new Map())).toEqual({
      ok: false,
      error: { type: 'duplicate_id', id: 'a' },
    })
    expect(suggestHouseholdSettlements(balances, new Map()).ok).toBe(false)
  })

  it('householdBalances rejeita saldo não inteiro em vez de lançar', () => {
    expect(householdBalances([balance('a', 1.5)], new Map())).toEqual({
      ok: false,
      error: { type: 'invalid_balance', id: 'a', value: 1.5 },
    })
  })
})

describe('chunkSettlementAmount', () => {
  it('valor dentro do limite vira um bloco só', () => {
    expect(chunkSettlementAmount(1)).toEqual([1])
    expect(chunkSettlementAmount(MAX_CENTS)).toEqual([MAX_CENTS])
  })

  it('acima do limite: blocos cheios mais o resto', () => {
    expect(chunkSettlementAmount(MAX_CENTS + 1)).toEqual([MAX_CENTS, 1])
    expect(chunkSettlementAmount(MAX_CENTS * 2)).toEqual([MAX_CENTS, MAX_CENTS])
  })

  it('valor inválido (0, negativo, não inteiro, NaN, Infinity) devolve lista vazia', () => {
    for (const value of [0, -5, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(chunkSettlementAmount(value)).toEqual([])
    }
  })
})
