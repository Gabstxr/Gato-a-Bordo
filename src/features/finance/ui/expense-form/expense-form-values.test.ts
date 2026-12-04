import { describe, expect, it } from 'vitest'

import { splitExpense } from '@/features/finance'
import type { ExpenseView, MemberView } from '@/features/finance/data/finance-api'

import { emptyParticipants, type ExpenseFormRaw } from './expense-form-model'
import { payerForHousehold } from './expense-form-model'
import { normalizeExpenseRaw, soloExpenseValues, valuesFromExpense } from './expense-form-values'

const A = 'a-ana'
const B = 'b-beto'
const C = 'c-caio'

function member(userId: string): MemberView {
  return { userId, role: 'editor', displayName: userId, householdId: null, joinedAt: '2026-11-01' }
}
const members = [A, B, C].map(member)

function expense(overrides: Partial<ExpenseView>): ExpenseView {
  return {
    id: 'e1',
    paidBy: C,
    paidByHouseholdId: null,
    amountCents: 10000,
    description: 'Jantar',
    category: 'alimentacao',
    spentOn: '2026-11-10',
    splitMode: 'equal',
    sharesPerUser: null,
    shares: [],
    createdAt: '2026-11-10T20:00:00Z',
    updatedAt: '2026-11-10T20:00:00Z',
    createdBy: C,
    updatedBy: null,
    ...overrides,
  }
}

describe('valuesFromExpense', () => {
  it('by_amount: mantém a pessoa com 0 marcada e preenche os valores', () => {
    const values = valuesFromExpense(
      expense({
        splitMode: 'by_amount',
        shares: [
          { userId: A, amountCents: 0 },
          { userId: B, amountCents: 3333 },
          { userId: C, amountCents: 6667 },
        ],
      }),
      members,
    )
    expect(values.amount).toBe('100,00')
    expect(values.participants[A]).toEqual({ included: true, amount: '0,00', shares: '1' })
    expect(values.participants[B]?.amount).toBe('33,33')
    expect(values.participants[C]?.amount).toBe('66,67')
  })

  it('equal: marca só quem tem parte e a redivisão do motor reproduz as partes gravadas', () => {
    const stored = [
      { userId: A, amountCents: 3334 },
      { userId: B, amountCents: 3333 },
      { userId: C, amountCents: 3333 },
    ]
    const values = valuesFromExpense(expense({ shares: stored }), members)
    expect(Object.values(values.participants).every((p) => p.included)).toBe(true)
    expect(values.participants[A]?.amount).toBe('')

    const result = splitExpense(
      {
        id: 'e1',
        paidBy: C,
        amountCents: 10000,
        splitMode: 'equal',
        participants: [A, B, C].map((userId) => ({ kind: 'person', userId })),
      },
      { members: [A, B, C], households: new Map() },
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.map((part) => [part.userId, part.amountCents])).toEqual(
        stored.map((part) => [part.userId, part.amountCents]),
      )
    }
  })

  it('equal com pessoas fora do app: preenche a contagem e a redivisão reproduz as partes', () => {
    const stored = [
      { userId: A, amountCents: 7500 },
      { userId: B, amountCents: 7500 },
    ]
    const values = valuesFromExpense(
      expense({ amountCents: 30000, shares: stored, extraPeople: 2 }),
      members,
    )
    expect(values.extraPeople).toBe('2')
    const result = splitExpense(
      {
        id: 'e1',
        paidBy: C,
        amountCents: 30000,
        splitMode: 'equal',
        participants: [A, B].map((userId) => ({ kind: 'person', userId })),
        extraPeople: 2,
      },
      { members: [A, B, C], households: new Map() },
    )
    expect(result.ok && result.value.map((part) => part.amountCents)).toEqual([7500, 7500])
  })

  it('despesa sem contagem gravada vira "0"', () => {
    expect(valuesFromExpense(expense({}), members).extraPeople).toBe('0')
  })

  it('by_share: usa as cotas gravadas e 1 para quem não tem', () => {
    const values = valuesFromExpense(
      expense({
        splitMode: 'by_share',
        sharesPerUser: { [A]: 3 },
        shares: [{ userId: A, amountCents: 10000 }],
      }),
      members,
    )
    expect(values.participants[A]).toMatchObject({ included: true, shares: '3' })
    expect(values.participants[B]).toMatchObject({ included: false, shares: '1' })
  })
})

describe('normalizeExpenseRaw', () => {
  const initial: ExpenseFormRaw = {
    description: 'Inicial',
    amount: '10,00',
    category: 'outros',
    spentOn: '2026-11-10',
    paidBy: A,
    paidByHouseholdId: '',
    splitMode: 'equal',
    participants: emptyParticipants([A, B], true),
    extraPeople: '0',
  }

  it('devolve os iniciais quando nada foi observado', () => {
    expect(normalizeExpenseRaw({}, initial)).toEqual(initial)
  })

  it('completa campos e participantes que faltam, preferindo o valor atual', () => {
    const result = normalizeExpenseRaw(
      {
        amount: '',
        splitMode: 'by_share',
        participants: { [A]: { included: false }, [B]: { shares: '4' } },
      },
      initial,
    )
    expect(result.amount).toBe('')
    expect(result.description).toBe('Inicial')
    expect(result.splitMode).toBe('by_share')
    expect(result.participants[A]).toEqual({ included: false, amount: '', shares: '1' })
    expect(result.participants[B]).toEqual({ included: true, amount: '', shares: '4' })
  })

  it('ignora participantes que não existem nos iniciais', () => {
    const result = normalizeExpenseRaw({ participants: { fantasma: { included: true } } }, initial)
    expect(Object.keys(result.participants)).toEqual([A, B])
  })
})

describe('payerForHousehold', () => {
  const inHousehold = (userId: string): MemberView => ({ ...member(userId), householdId: 'h1' })
  const couple = [inHousehold(B), inHousehold(A), member(C)]

  it('usa o usuário atual quando ele está no núcleo', () => {
    expect(payerForHousehold('h1', couple, B)).toBe(B)
  })

  it('senão usa o primeiro membro do núcleo por id', () => {
    expect(payerForHousehold('h1', couple, C)).toBe(A)
  })

  it('núcleo sem membros devolve null', () => {
    expect(payerForHousehold('h9', couple, A)).toBeNull()
  })
})

describe('soloExpenseValues', () => {
  it('força pagador, divisão igual e só o próprio membro', () => {
    const raw = valuesFromExpense(
      expense({
        paidByHouseholdId: 'h1',
        splitMode: 'by_amount',
        shares: [{ userId: A, amountCents: 10000 }],
      }),
      members,
    )
    const solo = soloExpenseValues(raw, A)
    expect(solo).toMatchObject({ paidBy: A, paidByHouseholdId: '', splitMode: 'equal' })
    expect(Object.keys(solo.participants)).toEqual([A])
  })
})
