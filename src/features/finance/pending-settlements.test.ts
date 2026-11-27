import { describe, expect, it } from 'vitest'

import { computeBalancesFromStored } from './balances'
import {
  confirmedSettlements,
  findPendingFor,
  pendingSettlements,
  pendingTotalFor,
  suggestSettlements,
} from './settlements'
import { unwrap } from './test-helpers'
import type { Settlement, StoredExpense } from './types'

const members = ['a', 'b', 'c']

/** a pagou 9000 e dividiu em 3: a +6000, b -3000, c -3000. */
const dinner: StoredExpense = {
  id: 'e1',
  paidBy: 'a',
  paidByHouseholdId: null,
  amountCents: 9000,
  shares: members.map((userId) => ({ userId, amountCents: 3000 })),
}

function balances(settlements: Settlement[]): Record<string, number> {
  const result = unwrap(
    computeBalancesFromStored({
      expenses: [dinner],
      settlements,
      members,
      households: new Map(),
    }),
  )
  return Object.fromEntries(result.map((b) => [b.userId, b.balanceCents]))
}

const paid = (pending: boolean): Settlement => ({
  id: 's1',
  fromUserId: 'b',
  toUserId: 'a',
  amountCents: 2000,
  pending,
})

describe('acertos pendentes no saldo', () => {
  it('o saldo ignora o acerto pendente', () => {
    expect(balances([paid(true)])).toEqual({ a: 6000, b: -3000, c: -3000 })
  })

  it('o campo ausente conta como confirmado (linhas antigas)', () => {
    const legacy: Settlement = { id: 's1', fromUserId: 'b', toUserId: 'a', amountCents: 2000 }
    expect(balances([legacy])).toEqual({ a: 4000, b: -1000, c: -3000 })
  })

  it('confirmar muda o saldo: pendente -> confirmado', () => {
    const before = balances([paid(true)])
    const after = balances([paid(false)])
    expect(before.b).toBe(-3000)
    expect(after.b).toBe(-1000)
    expect(after.a).toBe(4000)
    expect(after.c).toBe(before.c)
  })

  it('a soma dos saldos continua zero com pendentes e confirmados misturados', () => {
    const mixed: Settlement[] = [
      paid(true),
      { id: 's2', fromUserId: 'c', toUserId: 'a', amountCents: 500, pending: false },
      { id: 's3', fromUserId: 'c', toUserId: 'b', amountCents: 700, pending: true },
    ]
    const result = balances(mixed)
    expect(Object.values(result).reduce((sum, cents) => sum + cents, 0)).toBe(0)
    expect(result).toEqual({ a: 5500, b: -3000, c: -2500 })
  })

  it('o pendente é validado mesmo sem contar: valor inválido e ids repetidos falham', () => {
    const run = (settlements: Settlement[]) =>
      computeBalancesFromStored({ expenses: [], settlements, members, households: new Map() })
    expect(run([{ ...paid(true), amountCents: 0 }]).ok).toBe(false)
    expect(run([{ ...paid(true), toUserId: 'b' }]).ok).toBe(false)
    expect(run([paid(true), paid(true)])).toEqual({
      ok: false,
      error: { type: 'duplicate_id', id: 's1' },
    })
  })

  it('pendente para quem saiu da viagem não derruba o cálculo; confirmado sim', () => {
    const run = (pending: boolean) =>
      computeBalancesFromStored({
        expenses: [dinner],
        settlements: [{ ...paid(pending), toUserId: 'ex' }],
        members,
        households: new Map(),
      })
    expect(run(true).ok).toBe(true)
    expect(run(false)).toEqual({
      ok: false,
      error: { type: 'settlement_not_member', index: 0, userId: 'ex' },
    })
  })

  it('os totais de acertos recebidos e pagos não incluem o pendente', () => {
    const result = unwrap(
      computeBalancesFromStored({
        expenses: [dinner],
        settlements: [paid(true)],
        members,
        households: new Map(),
      }),
    )
    for (const balance of result) {
      expect(balance.settlementsPaidCents).toBe(0)
      expect(balance.settlementsReceivedCents).toBe(0)
    }
  })
})

describe('lista de pendentes', () => {
  const list: Settlement[] = [
    paid(true),
    { id: 's2', fromUserId: 'c', toUserId: 'a', amountCents: 500, pending: false },
    { id: 's3', fromUserId: 'c', toUserId: 'b', amountCents: 700 },
  ]

  it('separa pendentes de confirmados sem perder nenhum', () => {
    expect(pendingSettlements(list).map((s) => s.id)).toEqual(['s1'])
    expect(confirmedSettlements(list).map((s) => s.id)).toEqual(['s2', 's3'])
  })

  it('findPendingFor casa só o mesmo de->para pendente', () => {
    expect(findPendingFor(list, ['b'], ['a'])?.id).toBe('s1')
    expect(findPendingFor(list, ['a'], ['b'])).toBeNull()
    // s2 é de c para a, mas está confirmado: não conta como pendente.
    expect(findPendingFor(list, ['c'], ['a'])).toBeNull()
    // Por núcleo: qualquer pessoa do núcleo pagador para qualquer do recebedor.
    expect(findPendingFor(list, ['x', 'b'], ['y', 'a'])?.id).toBe('s1')
  })
})

describe('pendingTotalFor', () => {
  it('soma só os pendentes do mesmo de->para', () => {
    const list: Settlement[] = [
      { id: 'a', fromUserId: 'b', toUserId: 'a', amountCents: 300, pending: true },
      { id: 'b', fromUserId: 'b', toUserId: 'a', amountCents: 200, pending: true },
      { id: 'c', fromUserId: 'b', toUserId: 'a', amountCents: 900, pending: false },
      { id: 'd', fromUserId: 'c', toUserId: 'a', amountCents: 700, pending: true },
    ]
    expect(pendingTotalFor(list, ['b'], ['a'])).toBe(500)
    expect(pendingTotalFor(list, ['b', 'c'], ['a'])).toBe(1200)
    expect(pendingTotalFor(list, ['a'], ['b'])).toBe(0)
  })
})

describe('sugestões com pendentes', () => {
  it('continuam saindo dos saldos confirmados (a sugestão não some)', () => {
    const result = unwrap(
      computeBalancesFromStored({
        expenses: [dinner],
        settlements: [paid(true)],
        members,
        households: new Map(),
      }),
    )
    const suggestions = unwrap(suggestSettlements(result))
    expect(suggestions).toEqual([
      { fromUserId: 'b', toUserId: 'a', amountCents: 3000 },
      { fromUserId: 'c', toUserId: 'a', amountCents: 3000 },
    ])
  })
})
