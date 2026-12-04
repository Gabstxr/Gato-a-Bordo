import { describe, expect, it } from 'vitest'
import { computeBalancesFromStored, outsideShareCents } from './balances'
import { MAX_CENTS, MAX_SPLITS } from './cents'
import { splitExpense } from './split'
import { computeBalancesByResplit, ctxOf, household, person, unwrap } from './test-helpers'
import type { Expense, PersonBalance, Settlement, StoredExpense } from './types'

const members = ['a', 'b', 'c']
const none = new Map<string, string>()

function equal(id: string, paidBy: string, amountCents: number, ids: string[]): Expense {
  return { id, paidBy, amountCents, splitMode: 'equal', participants: ids.map(person) }
}

function balancesOf(
  expenses: Expense[],
  settlements: Settlement[] = [],
  households: ReadonlyMap<string, string> = none,
): Record<string, number> {
  const result = unwrap(computeBalancesByResplit({ expenses, settlements, members, households }))
  return Object.fromEntries(result.map((b) => [b.userId, b.balanceCents]))
}

describe('computeBalancesByResplit (helper de teste: divide e calcula)', () => {
  it('quem pagou também participa: recebe só a parte dos outros', () => {
    expect(balancesOf([equal('e1', 'a', 9000, ['a', 'b', 'c'])])).toEqual({
      a: 6000,
      b: -3000,
      c: -3000,
    })
  })

  it('quem pagou não participa: recebe o total', () => {
    expect(balancesOf([equal('e1', 'a', 9000, ['b', 'c'])])).toEqual({
      a: 9000,
      b: -4500,
      c: -4500,
    })
  })

  it('exemplo do CLAUDE.md: R$ 300,00 entre casal A+B e C (paga C); casal deve 20000', () => {
    const households = new Map([
      ['a', 'h1'],
      ['b', 'h1'],
    ])
    const expense: Expense = {
      id: 'e1',
      paidBy: 'c',
      amountCents: 30000,
      splitMode: 'equal',
      participants: [household('h1'), person('c')],
    }
    const result = unwrap(
      computeBalancesByResplit({ expenses: [expense], settlements: [], members, households }),
    )
    expect(result.map((b) => [b.userId, b.owedCents])).toEqual([
      ['a', 10000],
      ['b', 10000],
      ['c', 10000],
    ])
    expect(balancesOf([expense], [], households)).toEqual({ a: -10000, b: -10000, c: 20000 })
  })

  it('expõe pago, devido e acertos separadamente', () => {
    const result = unwrap(
      computeBalancesByResplit({
        expenses: [equal('e1', 'a', 1000, ['a', 'b'])],
        settlements: [{ id: 's1', fromUserId: 'b', toUserId: 'a', amountCents: 200 }],
        members: ['b', 'a'],
        households: none,
      }),
    )
    const expected: PersonBalance[] = [
      {
        userId: 'a',
        paidCents: 1000,
        owedCents: 500,
        outsideCents: 0,
        settlementsReceivedCents: 200,
        settlementsPaidCents: 0,
        balanceCents: 300,
      },
      {
        userId: 'b',
        paidCents: 0,
        owedCents: 500,
        outsideCents: 0,
        settlementsReceivedCents: 0,
        settlementsPaidCents: 200,
        balanceCents: -300,
      },
    ]
    expect(result).toEqual(expected)
  })

  it('acerto parcial reduz a dívida sem zerá-la', () => {
    const expenses = [equal('e1', 'a', 3000, ['a', 'b', 'c'])]
    expect(balancesOf(expenses)).toEqual({ a: 2000, b: -1000, c: -1000 })
    expect(
      balancesOf(expenses, [{ id: 's2', fromUserId: 'b', toUserId: 'a', amountCents: 400 }]),
    ).toEqual({
      a: 1600,
      b: -600,
      c: -1000,
    })
  })

  it('acerto total zera o saldo', () => {
    const expenses = [equal('e1', 'a', 3000, ['a', 'b', 'c'])]
    const settlements = [
      { id: 's3', fromUserId: 'b', toUserId: 'a', amountCents: 1000 },
      { id: 's4', fromUserId: 'c', toUserId: 'a', amountCents: 1000 },
    ]
    expect(balancesOf(expenses, settlements)).toEqual({ a: 0, b: 0, c: 0 })
  })

  it('acerto maior que a dívida inverte o sinal do saldo', () => {
    const expenses = [equal('e1', 'a', 2000, ['a', 'b'])]
    expect(balancesOf(expenses)).toEqual({ a: 1000, b: -1000, c: 0 })
    expect(
      balancesOf(expenses, [{ id: 's5', fromUserId: 'b', toUserId: 'a', amountCents: 1500 }]),
    ).toEqual({
      a: -500,
      b: 500,
      c: 0,
    })
  })

  it('sem despesas nem acertos, todos os saldos são zero', () => {
    expect(balancesOf([])).toEqual({ a: 0, b: 0, c: 0 })
  })

  it('propaga o erro de domínio da despesa', () => {
    const result = computeBalancesByResplit({
      expenses: [equal('e9', 'a', 100, ['x'])],
      settlements: [],
      members,
      households: none,
    })
    expect(result).toEqual({
      ok: false,
      error: { type: 'not_member', expenseId: 'e9', userId: 'x' },
    })
  })

  it('valida acertos: valor, si mesmo e não membro', () => {
    const run = (settlement: Settlement) =>
      computeBalancesByResplit({
        expenses: [],
        settlements: [settlement],
        members,
        households: none,
      })
    expect(run({ id: 's6', fromUserId: 'a', toUserId: 'b', amountCents: 0 })).toEqual({
      ok: false,
      error: { type: 'settlement_invalid_amount', index: 0, value: 0 },
    })
    expect(run({ id: 's7', fromUserId: 'a', toUserId: 'b', amountCents: 1.5 }).ok).toBe(false)
    expect(run({ id: 's8', fromUserId: 'a', toUserId: 'a', amountCents: 10 })).toEqual({
      ok: false,
      error: { type: 'settlement_self', index: 0, userId: 'a' },
    })
    expect(run({ id: 's9', fromUserId: 'a', toUserId: 'x', amountCents: 10 })).toEqual({
      ok: false,
      error: { type: 'settlement_not_member', index: 0, userId: 'x' },
    })
    expect(run({ id: 's10', fromUserId: 'a', toUserId: 'b', amountCents: 2 ** 60 })).toEqual({
      ok: false,
      error: { type: 'settlement_overflow', index: 0 },
    })
  })

  it('overflow acumulado do pago: 9008 despesas de 10^12 pagas pela mesma pessoa', () => {
    const expense = (i: number): StoredExpense => ({
      id: `e${i}`,
      paidBy: 'a',
      paidByHouseholdId: null,
      amountCents: MAX_CENTS,
      shares: [{ userId: 'b', amountCents: MAX_CENTS }],
    })
    const result = computeBalancesFromStored({
      expenses: Array.from({ length: 9008 }, (_, i) => expense(i)),
      settlements: [],
      members,
      households: new Map(),
    })
    expect(result).toEqual({ ok: false, error: { type: 'balance_overflow', userId: 'a' } })
  })

  it('overflow no devido acumulado de uma pessoa', () => {
    const expense = (i: number): StoredExpense => ({
      id: `e${i}`,
      paidBy: i % 2 === 0 ? 'a' : 'b',
      paidByHouseholdId: null,
      amountCents: MAX_CENTS,
      shares: [{ userId: 'c', amountCents: MAX_CENTS }],
    })
    const result = computeBalancesFromStored({
      expenses: Array.from({ length: 9008 }, (_, i) => expense(i)),
      settlements: [],
      members,
      households: new Map(),
    })
    expect(result).toEqual({ ok: false, error: { type: 'balance_overflow', userId: 'c' } })
  })

  it('despesa exatamente no teto de 10^12 funciona', () => {
    expect(balancesOf([equal('e1', 'a', MAX_CENTS, ['b'])])).toEqual({
      a: MAX_CENTS,
      b: -MAX_CENTS,
      c: 0,
    })
  })

  it('by_amount com parte de 0 centavo não derruba os saldos da viagem', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'a',
      amountCents: 1000,
      splitMode: 'by_amount',
      participants: [
        { userId: 'a', amountCents: 1000 },
        { userId: 'b', amountCents: 0 },
      ],
    }
    expect(balancesOf([expense, equal('e2', 'b', 300, ['a', 'b', 'c'])])).toEqual({
      a: -100,
      b: 200,
      c: -100,
    })
  })
})

describe('computeBalancesFromStored', () => {
  const stored = (
    id: string,
    paidBy: string,
    amountCents: number,
    shares: [string, number][],
  ): StoredExpense => ({
    id,
    paidBy,
    paidByHouseholdId: null,
    amountCents,
    shares: shares.map(([userId, cents]) => ({ userId, amountCents: cents })),
  })
  const run = (expenses: StoredExpense[], settlements: Settlement[] = []) =>
    computeBalancesFromStored({ expenses, settlements, members, households: new Map() })
  const balancesFrom = (expenses: StoredExpense[], settlements: Settlement[] = []) =>
    Object.fromEntries(unwrap(run(expenses, settlements)).map((b) => [b.userId, b.balanceCents]))

  it('respeita partes válidas fora do padrão: equal gravado como [0, 1, 1] não é redividido', () => {
    // splitExpense daria [1, 1, 0]; o que vale é o que está gravado.
    const expenses = [
      stored('e1', 'a', 2, [
        ['a', 0],
        ['b', 1],
        ['c', 1],
      ]),
    ]
    const result = unwrap(run(expenses))
    expect(result.map((b) => [b.userId, b.owedCents, b.balanceCents])).toEqual([
      ['a', 0, 2],
      ['b', 1, -1],
      ['c', 1, -1],
    ])
  })

  it('usa as partes gravadas mesmo quando diferem de uma divisão igual', () => {
    expect(
      balancesFrom([
        stored('e1', 'a', 1000, [
          ['a', 700],
          ['b', 300],
        ]),
      ]),
    ).toEqual({ a: 300, b: -300, c: 0 })
  })

  it('mesmo resultado que dividir e gravar (ida e volta com splitExpense)', () => {
    const e = equal('e1', 'a', 100, ['a', 'b', 'c'])
    const parts = unwrap(splitExpense(e, ctxOf(members)))
    const shares: [string, number][] = parts.map((p) => [p.userId, p.amountCents])
    expect(balancesFrom([stored('e1', 'a', 100, shares)])).toEqual(balancesOf([e]))
  })

  it('acertos: A deve 5000 e paga 5000 a B; os dois saldos vão a zero', () => {
    const expenses = [
      stored('e1', 'b', 10000, [
        ['a', 5000],
        ['b', 5000],
      ]),
    ]
    expect(balancesFrom(expenses)).toEqual({ a: -5000, b: 5000, c: 0 })
    expect(
      balancesFrom(expenses, [{ id: 's11', fromUserId: 'a', toUserId: 'b', amountCents: 5000 }]),
    ).toEqual({ a: 0, b: 0, c: 0 })
  })

  it('ignora membros repetidos', () => {
    const result = computeBalancesFromStored({
      expenses: [],
      settlements: [],
      members: ['b', 'a', 'b'],
      households: new Map(),
    })
    expect(unwrap(result).map((b) => b.userId)).toEqual(['a', 'b'])
  })

  describe('conta conjunta (paidByHouseholdId)', () => {
    const couple = new Map([
      ['a', 'h1'],
      ['b', 'h1'],
    ])
    const joint = (
      id: string,
      paidBy: string,
      amountCents: number,
      shares: [string, number][],
    ): StoredExpense => ({
      id,
      paidBy,
      paidByHouseholdId: 'h1',
      amountCents,
      shares: shares.map(([userId, cents]) => ({ userId, amountCents: cents })),
    })
    const runJoint = (expenses: StoredExpense[], households = couple) =>
      computeBalancesFromStored({ expenses, settlements: [], members, households })
    const byUser = (expenses: StoredExpense[]) =>
      Object.fromEntries(unwrap(runJoint(expenses)).map((b) => [b.userId, b.balanceCents]))

    it('R$ 200 do casal {A,B} dividido igual entre A e B: saldos zerados', () => {
      expect(
        byUser([
          joint('e1', 'a', 20000, [
            ['a', 10000],
            ['b', 10000],
          ]),
        ]),
      ).toEqual({ a: 0, b: 0, c: 0 })
    })

    it('R$ 300 do casal dividido entre A, B e C: C deve 100, A e B recebem 50 cada', () => {
      const balances = byUser([
        joint('e1', 'b', 30000, [
          ['a', 10000],
          ['b', 10000],
          ['c', 10000],
        ]),
      ])
      expect(balances).toEqual({ a: 5000, b: 5000, c: -10000 })
    })

    it('o titular (paidBy) não muda o resultado', () => {
      const parts: [string, number][] = [
        ['a', 10000],
        ['b', 10000],
        ['c', 10000],
      ]
      expect(byUser([joint('e1', 'a', 30000, parts)])).toEqual(
        byUser([joint('e1', 'b', 30000, parts)]),
      )
    })

    it('resto de centavo vai 1 a 1 em ordem crescente de id, e a soma dos saldos é zero', () => {
      const trio = new Map([
        ['c', 'h1'],
        ['a', 'h1'],
        ['b', 'h1'],
      ])
      const result = unwrap(runJoint([joint('e1', 'c', 100, [['c', 100]])], trio))
      // 100 / 3 = 33 + resto 1 para 'a'.
      expect(result.map((b) => [b.userId, b.paidCents])).toEqual([
        ['a', 34],
        ['b', 33],
        ['c', 33],
      ])
      expect(result.reduce((sum, b) => sum + b.balanceCents, 0)).toBe(0)
    })

    it('só os membros ATUAIS do núcleo contam (ex-membro no mapa é ignorado)', () => {
      const withGhost = new Map([...couple, ['ghost', 'h1']])
      expect(byUser([joint('e1', 'a', 20000, [['c', 20000]])])).toEqual(
        Object.fromEntries(
          unwrap(runJoint([joint('e1', 'a', 20000, [['c', 20000]])], withGhost)).map((b) => [
            b.userId,
            b.balanceCents,
          ]),
        ),
      )
    })

    it('núcleo de uma pessoa só: equivale a pagamento individual', () => {
      const solo = new Map([['a', 'h9']])
      const expense: StoredExpense = {
        ...joint('e1', 'a', 1000, [['b', 1000]]),
        paidByHouseholdId: 'h9',
      }
      expect(unwrap(runJoint([expense], solo)).map((b) => b.balanceCents)).toEqual([1000, -1000, 0])
    })

    it('paidBy fora do núcleo: payer_not_in_household', () => {
      expect(runJoint([joint('e1', 'c', 100, [['c', 100]])])).toEqual({
        ok: false,
        error: { type: 'payer_not_in_household', expenseId: 'e1', userId: 'c', householdId: 'h1' },
      })
    })

    it('núcleo sem nenhum membro (mapa vazio): payer_not_in_household', () => {
      const result = runJoint([joint('e1', 'a', 100, [['a', 100]])], new Map())
      expect(result.ok).toBe(false)
    })

    it('núcleo fora de knownHouseholdIds: unknown_household', () => {
      const result = computeBalancesFromStored({
        expenses: [joint('e1', 'a', 100, [['a', 100]])],
        settlements: [],
        members,
        households: couple,
        knownHouseholdIds: new Set(['outro']),
      })
      expect(result).toEqual({
        ok: false,
        error: { type: 'unknown_household', expenseId: 'e1', householdId: 'h1' },
      })
    })

    it('conjunta e individual convivem; o pago total continua igual ao total gasto', () => {
      const result = unwrap(
        runJoint([
          joint('e1', 'a', 20001, [['c', 20001]]),
          { ...joint('e2', 'c', 500, [['a', 500]]), paidByHouseholdId: null },
        ]),
      )
      expect(result.reduce((sum, b) => sum + b.paidCents, 0)).toBe(20501)
      expect(result.reduce((sum, b) => sum + b.balanceCents, 0)).toBe(0)
    })
  })

  describe('validação (só regras do servidor)', () => {
    const fail = (expense: StoredExpense) => {
      const result = run([expense])
      return result.ok ? null : result.error
    }

    it('rejeita id de despesa repetido', () => {
      const e = stored('e1', 'a', 100, [['a', 100]])
      expect(run([e, e])).toEqual({ ok: false, error: { type: 'duplicate_id', id: 'e1' } })
    })

    it('rejeita id de acerto repetido', () => {
      const s: Settlement = { id: 'x1', fromUserId: 'a', toUserId: 'b', amountCents: 10 }
      expect(run([], [s, { ...s, amountCents: 20 }])).toEqual({
        ok: false,
        error: { type: 'duplicate_id', id: 'x1' },
      })
    })

    it('soma das partes diferente do total', () => {
      expect(fail(stored('e1', 'a', 100, [['a', 99]]))).toEqual({
        type: 'amount_mismatch',
        expenseId: 'e1',
        expectedCents: 100,
        actualCents: 99,
      })
    })

    it('parte negativa ou fracionada é invalid_amount; zero é aceito', () => {
      for (const value of [-1, 0.5, Number.NaN]) {
        expect(
          fail(
            stored('e1', 'a', 100, [
              ['a', 100],
              ['b', value],
            ]),
          ),
        ).toEqual({ type: 'invalid_amount', expenseId: 'e1', userId: 'b', value })
      }
      expect(
        run([
          stored('e1', 'a', 100, [
            ['a', 100],
            ['b', 0],
          ]),
        ]).ok,
      ).toBe(true)
    })

    it('total inválido, pagador e participantes fora da viagem, duplicado e vazio', () => {
      expect(fail(stored('e1', 'a', 0, [['a', 0]]))).toEqual({
        type: 'invalid_amount',
        expenseId: 'e1',
        userId: null,
        value: 0,
      })
      expect(fail(stored('e1', 'x', 10, [['a', 10]]))).toEqual({
        type: 'payer_not_member',
        expenseId: 'e1',
        userId: 'x',
      })
      expect(fail(stored('e1', 'a', 10, [['x', 10]]))).toEqual({
        type: 'not_member',
        expenseId: 'e1',
        userId: 'x',
      })
      expect(
        fail(
          stored('e1', 'a', 10, [
            ['a', 5],
            ['a', 5],
          ]),
        ),
      ).toEqual({ type: 'duplicate_participant', expenseId: 'e1', userId: 'a' })
      expect(fail(stored('e1', 'a', 10, []))).toEqual({
        type: 'empty_participants',
        expenseId: 'e1',
      })
    })

    it('limite de 10^12 no total e na parte: no limite aceita, +1 é overflow', () => {
      expect(run([stored('e1', 'a', MAX_CENTS, [['a', MAX_CENTS]])]).ok).toBe(true)
      expect(fail(stored('e1', 'a', MAX_CENTS + 1, [['a', MAX_CENTS + 1]]))).toEqual({
        type: 'overflow',
        expenseId: 'e1',
      })
      expect(
        fail(
          stored('e1', 'a', MAX_CENTS, [
            ['a', MAX_CENTS + 1],
            ['b', 0],
          ]),
        ),
      ).toEqual({ type: 'overflow', expenseId: 'e1' })
    })

    it('limite de 100 partes: 100 aceita, 101 é too_many_participants', () => {
      const many = (n: number) => {
        const ids = Array.from({ length: n }, (_, i) => `u${String(i).padStart(3, '0')}`)
        const parts: [string, number][] = ids.map((id) => [id, 1])
        return computeBalancesFromStored({
          expenses: [stored('e1', 'u000', n, parts)],
          settlements: [],
          members: ids,
          households: new Map(),
        })
      }
      expect(many(MAX_SPLITS).ok).toBe(true)
      expect(many(MAX_SPLITS + 1)).toEqual({
        ok: false,
        error: { type: 'too_many_participants', expenseId: 'e1', count: 101, max: 100 },
      })
    })

    it('acerto no teto de 10^12 aceita; +1 é settlement_overflow', () => {
      const settle = (amountCents: number) =>
        run([], [{ id: 's12', fromUserId: 'a', toUserId: 'b', amountCents }])
      expect(settle(MAX_CENTS).ok).toBe(true)
      expect(settle(MAX_CENTS + 1)).toEqual({
        ok: false,
        error: { type: 'settlement_overflow', index: 0 },
      })
    })
  })
})

describe('computeBalancesFromStored: pessoas fora do app', () => {
  function stored(overrides: Partial<StoredExpense> = {}): StoredExpense {
    return {
      id: 'e1',
      paidBy: 'a',
      paidByHouseholdId: null,
      amountCents: 30000,
      shares: [
        { userId: 'a', amountCents: 10000 },
        { userId: 'b', amountCents: 10000 },
      ],
      extraPeople: 1,
      ...overrides,
    }
  }

  function run(expenses: StoredExpense[], households: ReadonlyMap<string, string> = none) {
    return computeBalancesFromStored({ expenses, settlements: [], members, households })
  }

  it('R$ 300 pagos por A entre A, B e 1 de fora: a parte de fora fica com A (A +100, B −100)', () => {
    const result = unwrap(run([stored()]))
    expect(result).toEqual([
      {
        userId: 'a',
        paidCents: 30000,
        owedCents: 10000,
        outsideCents: 10000,
        settlementsReceivedCents: 0,
        settlementsPaidCents: 0,
        balanceCents: 10000,
      },
      {
        userId: 'b',
        paidCents: 0,
        owedCents: 10000,
        outsideCents: 0,
        settlementsReceivedCents: 0,
        settlementsPaidCents: 0,
        balanceCents: -10000,
      },
      {
        userId: 'c',
        paidCents: 0,
        owedCents: 0,
        outsideCents: 0,
        settlementsReceivedCents: 0,
        settlementsPaidCents: 0,
        balanceCents: 0,
      },
    ])
    expect(result.reduce((sum, b) => sum + b.balanceCents, 0)).toBe(0)
  })

  it('quem pagou sem participar banca a parte de fora: B e C devem só as próprias partes', () => {
    const result = unwrap(
      run([
        stored({
          shares: [
            { userId: 'b', amountCents: 10000 },
            { userId: 'c', amountCents: 10000 },
          ],
        }),
      ]),
    )
    expect(result.map((b) => [b.userId, b.balanceCents, b.outsideCents])).toEqual([
      ['a', 20000, 10000],
      ['b', -10000, 0],
      ['c', -10000, 0],
    ])
  })

  it('conta conjunta: a parte de fora é dividida entre o núcleo como o valor pago', () => {
    const households = new Map([
      ['a', 'H'],
      ['b', 'H'],
    ])
    // 30001 entre A, C e 1 de fora: 10001, 10000; fora 10000. Núcleo H (A, B) paga.
    const result = unwrap(
      run(
        [
          stored({
            amountCents: 30001,
            paidByHouseholdId: 'H',
            shares: [
              { userId: 'a', amountCents: 10001 },
              { userId: 'c', amountCents: 10000 },
            ],
          }),
        ],
        households,
      ),
    )
    expect(result.map((b) => [b.userId, b.paidCents, b.outsideCents, b.balanceCents])).toEqual([
      ['a', 15001, 5000, 0],
      ['b', 15000, 5000, 10000],
      ['c', 0, 0, -10000],
    ])
    expect(result.reduce((sum, b) => sum + b.balanceCents, 0)).toBe(0)
  })

  it('total menor que o número de pessoas: partes somam o total, parte de fora zero', () => {
    const result = unwrap(
      run([
        stored({
          amountCents: 2,
          shares: [
            { userId: 'a', amountCents: 1 },
            { userId: 'b', amountCents: 1 },
          ],
        }),
      ]),
    )
    expect(result.map((b) => b.outsideCents)).toEqual([0, 0, 0])
    expect(result.map((b) => b.balanceCents)).toEqual([1, -1, 0])
  })

  it('acerto confirmado zera a dívida de quem participou', () => {
    const result = unwrap(
      computeBalancesFromStored({
        expenses: [stored()],
        settlements: [{ id: 's1', fromUserId: 'b', toUserId: 'a', amountCents: 10000 }],
        members,
        households: none,
      }),
    )
    expect(result.map((b) => b.balanceCents)).toEqual([0, 0, 0])
  })

  it('soma das partes maior que o total: amount_mismatch', () => {
    expect(run([stored({ amountCents: 15000 })])).toEqual({
      ok: false,
      error: { type: 'amount_mismatch', expenseId: 'e1', expectedCents: 15000, actualCents: 20000 },
    })
  })

  it('sem pessoas de fora, soma menor que o total continua amount_mismatch', () => {
    for (const extraPeople of [0, undefined]) {
      const expense: StoredExpense = { ...stored(), extraPeople }
      expect(run([expense])).toMatchObject({ ok: false, error: { type: 'amount_mismatch' } })
    }
  })

  it('contagem inválida: invalid_extra_people', () => {
    for (const extraPeople of [-1, 2.5, 51]) {
      expect(run([stored({ extraPeople })])).toEqual({
        ok: false,
        error: { type: 'invalid_extra_people', expenseId: 'e1', value: extraPeople },
      })
    }
  })

  it('outsideShareCents: total menos a soma das partes', () => {
    expect(outsideShareCents(stored())).toBe(10000)
    expect(outsideShareCents(stored({ extraPeople: 0, amountCents: 20000 }))).toBe(0)
  })

  it('dividir pelo motor e calcular dá o mesmo resultado (resplit)', () => {
    const expense: Expense = {
      ...equal('e1', 'a', 30000, ['a', 'b']),
      splitMode: 'equal',
      participants: [person('a'), person('b')],
      extraPeople: 1,
    }
    expect(balancesOf([expense])).toEqual({ a: 10000, b: -10000, c: 0 })
  })
})
