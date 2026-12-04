import { describe, expect, it } from 'vitest'
import { MAX_CENTS, MAX_SHARES, MAX_SPLITS } from './cents'
import { buildExpenseSplitsPayload, splitExpense } from './split'
import { ctxOf, household, person, unwrap } from './test-helpers'
import type { Json } from '@/types/database'
import type { EqualExpense, Expense, TripContext } from './types'

const ABC = ctxOf(['a', 'b', 'c'])

function equal(amountCents: number, ids: string[], paidBy = 'a'): EqualExpense {
  return {
    id: 'e1',
    paidBy,
    amountCents,
    splitMode: 'equal',
    participants: ids.map(person),
  }
}

const amounts = (expense: Expense, ctx = ABC) =>
  unwrap(splitExpense(expense, ctx)).map((s) => [s.userId, s.amountCents])

describe('splitExpense: equal', () => {
  it('R$ 100,00 / 3 distribui o resto por id: 3334, 3333, 3333', () => {
    expect(amounts(equal(10000, ['a', 'b', 'c']))).toEqual([
      ['a', 3334],
      ['b', 3333],
      ['c', 3333],
    ])
  })

  it('ordem de entrada embaralhada produz o mesmo resultado', () => {
    const expected = amounts(equal(10000, ['a', 'b', 'c']))
    expect(amounts(equal(10000, ['c', 'a', 'b']), ctxOf(['b', 'c', 'a']))).toEqual(expected)
    expect(amounts(equal(10000, ['b', 'c', 'a']), ctxOf(['c', 'b', 'a']))).toEqual(expected)
  })

  it('1 participante recebe tudo', () => {
    expect(amounts(equal(999, ['b']))).toEqual([['b', 999]])
  })

  it('total menor que o número de participantes gera partes de 0 centavo', () => {
    expect(amounts(equal(2, ['a', 'b', 'c']))).toEqual([
      ['a', 1],
      ['b', 1],
      ['c', 0],
    ])
  })

  it('quem pagou pode ou não participar da divisão', () => {
    expect(amounts(equal(1000, ['a', 'b'], 'a'))).toEqual([
      ['a', 500],
      ['b', 500],
    ])
    expect(amounts(equal(1000, ['b', 'c'], 'a'))).toEqual([
      ['b', 500],
      ['c', 500],
    ])
  })

  it('divide o teto de 10^12 sem perder centavo e sem incluir `shares`', () => {
    const parts = unwrap(splitExpense(equal(MAX_CENTS, ['a', 'b', 'c']), ABC))
    const sum = parts.reduce((acc, p) => acc + BigInt(p.amountCents), 0n)
    expect(sum).toBe(BigInt(MAX_CENTS))
    expect(parts.every((p) => !('shares' in p))).toBe(true)
  })

  it('limite de 100 pessoas: 100 aceita, 101 é too_many_participants', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `u${String(i).padStart(3, '0')}`)
    const run = (n: number) => splitExpense(equal(1000, ids(n), 'u000'), ctxOf(ids(101)))
    expect(unwrap(run(MAX_SPLITS))).toHaveLength(100)
    expect(run(MAX_SPLITS + 1)).toEqual({
      ok: false,
      error: { type: 'too_many_participants', expenseId: 'e1', count: 101, max: 100 },
    })
  })
})

describe('splitExpense: casal/núcleo', () => {
  const ctx = ctxOf(['a', 'b', 'c'], { a: 'h1', b: 'h1' })

  it('R$ 300,00 entre o casal A+B e a pessoa C: 10000 para cada um', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'c',
      amountCents: 30000,
      splitMode: 'equal',
      participants: [household('h1'), person('c')],
    }
    expect(amounts(expense, ctx)).toEqual([
      ['a', 10000],
      ['b', 10000],
      ['c', 10000],
    ])
  })

  it('escolher o núcleo equivale a escolher os dois membros', () => {
    const viaHousehold: Expense = {
      ...equal(30001, []),
      participants: [household('h1'), person('c')],
    }
    const viaPeople = equal(30001, ['a', 'b', 'c'])
    expect(amounts(viaHousehold, ctx)).toEqual(amounts(viaPeople, ctx))
  })

  it('by_share: cotas do núcleo valem por membro', () => {
    const expense: Expense = {
      id: 'e1',
      paidBy: 'a',
      amountCents: 50000,
      splitMode: 'by_share',
      participants: [
        { ...household('h1'), shares: 2 },
        { ...person('c'), shares: 1 },
      ],
    }
    expect(amounts(expense, ctx)).toEqual([
      ['a', 20000],
      ['b', 20000],
      ['c', 10000],
    ])
  })

  it('núcleo sem membros na viagem é erro; membros de fora da viagem são ignorados', () => {
    const outsider = ctxOf(['a', 'b'], { a: 'h1', z: 'h1' })
    const expense: Expense = { ...equal(100, []), participants: [household('h1')] }
    expect(amounts(expense, outsider)).toEqual([['a', 100]])

    const missing: Expense = { ...equal(100, []), participants: [household('nope')] }
    expect(splitExpense(missing, outsider)).toEqual({
      ok: false,
      error: { type: 'unknown_household', expenseId: 'e1', householdId: 'nope' },
    })
  })

  it('pessoa listada junto com o próprio núcleo é participante duplicado', () => {
    const expense: Expense = { ...equal(100, []), participants: [household('h1'), person('a')] }
    expect(splitExpense(expense, ctx)).toEqual({
      ok: false,
      error: { type: 'duplicate_participant', expenseId: 'e1', userId: 'a' },
    })
  })
})

describe('splitExpense: by_amount', () => {
  const byAmount = (
    amountCents: number,
    participants: { userId: string; amountCents: number }[],
  ): Expense => ({ id: 'e1', paidBy: 'a', amountCents, splitMode: 'by_amount', participants })

  it('aceita quando a soma é igual ao total', () => {
    expect(
      amounts(
        byAmount(1000, [
          { userId: 'c', amountCents: 100 },
          { userId: 'a', amountCents: 900 },
        ]),
      ),
    ).toEqual([
      ['a', 900],
      ['c', 100],
    ])
  })

  it('soma errada é erro tipado, sem ajuste silencioso', () => {
    expect(
      splitExpense(
        byAmount(1000, [
          { userId: 'a', amountCents: 500 },
          { userId: 'b', amountCents: 499 },
        ]),
        ABC,
      ),
    ).toEqual({
      ok: false,
      error: { type: 'amount_mismatch', expenseId: 'e1', expectedCents: 1000, actualCents: 999 },
    })
  })

  it('parte de 0 centavo é aceita (o banco aceita partes ≥ 0)', () => {
    expect(
      amounts(
        byAmount(1000, [
          { userId: 'a', amountCents: 1000 },
          { userId: 'b', amountCents: 0 },
          { userId: 'c', amountCents: 0 },
        ]),
      ),
    ).toEqual([
      ['a', 1000],
      ['b', 0],
      ['c', 0],
    ])
  })

  it('tudo zerado não fecha a soma de um total > 0', () => {
    expect(splitExpense(byAmount(10, [{ userId: 'a', amountCents: 0 }]), ABC)).toEqual({
      ok: false,
      error: { type: 'amount_mismatch', expenseId: 'e1', expectedCents: 10, actualCents: 0 },
    })
  })

  it('limites: parte e total no teto aceitam; +1 é overflow; mais de 100 partes é erro', () => {
    expect(
      splitExpense(byAmount(MAX_CENTS, [{ userId: 'a', amountCents: MAX_CENTS }]), ABC).ok,
    ).toBe(true)
    expect(
      splitExpense(byAmount(MAX_CENTS + 1, [{ userId: 'a', amountCents: MAX_CENTS + 1 }]), ABC),
    ).toEqual({ ok: false, error: { type: 'overflow', expenseId: 'e1' } })
    expect(
      splitExpense(
        byAmount(MAX_CENTS, [
          { userId: 'a', amountCents: MAX_CENTS + 1 },
          { userId: 'b', amountCents: 0 },
        ]),
        ABC,
      ),
    ).toEqual({ ok: false, error: { type: 'overflow', expenseId: 'e1' } })
    const ids = ['a', ...Array.from({ length: 100 }, (_, i) => `u${String(i).padStart(3, '0')}`)]
    const result = splitExpense(
      byAmount(
        101,
        ids.map((userId) => ({ userId, amountCents: 1 })),
      ),
      ctxOf(ids),
    )
    expect(result).toEqual({
      ok: false,
      error: { type: 'too_many_participants', expenseId: 'e1', count: 101, max: 100 },
    })
    const ok100 = splitExpense(
      byAmount(
        100,
        ids.slice(0, 100).map((userId) => ({ userId, amountCents: 1 })),
      ),
      ctxOf(ids),
    )
    expect(ok100.ok).toBe(true)
  })

  it('valor de participante negativo ou fracionado é invalid_amount', () => {
    for (const value of [-1, 1.5, Number.NaN]) {
      const result = splitExpense(
        byAmount(1000, [
          { userId: 'a', amountCents: 1000 },
          { userId: 'b', amountCents: value },
        ]),
        ABC,
      )
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error.type).toBe('invalid_amount')
    }
  })

  it('participantes vazios e duplicados são erros tipados', () => {
    expect(splitExpense(byAmount(10, []), ABC)).toEqual({
      ok: false,
      error: { type: 'empty_participants', expenseId: 'e1' },
    })
    expect(
      splitExpense(
        byAmount(10, [
          { userId: 'a', amountCents: 5 },
          { userId: 'a', amountCents: 5 },
        ]),
        ABC,
      ),
    ).toEqual({
      ok: false,
      error: { type: 'duplicate_participant', expenseId: 'e1', userId: 'a' },
    })
  })

  it('valor individual além do inteiro seguro é overflow', () => {
    const result = splitExpense(
      byAmount(10, [{ userId: 'a', amountCents: Number.MAX_SAFE_INTEGER + 1 }]),
      ABC,
    )
    expect(result).toEqual({ ok: false, error: { type: 'overflow', expenseId: 'e1' } })
  })
})

describe('splitExpense: by_share', () => {
  const byShare = (amountCents: number, shares: Record<string, number>): Expense => ({
    id: 'e1',
    paidBy: 'a',
    amountCents,
    splitMode: 'by_share',
    participants: Object.entries(shares).map(([userId, n]) => ({ ...person(userId), shares: n })),
  })

  it('2:1:1 de 1001 centavos: o maior resto (1ª cota fracionada) fica com o centavo extra', () => {
    expect(amounts(byShare(1001, { a: 2, b: 1, c: 1 }))).toEqual([
      ['a', 501],
      ['b', 250],
      ['c', 250],
    ])
  })

  it('o centavo extra vai para o maior resto, não para o menor id', () => {
    // exato: 10*3/7 = 4,2857 (a, b) e 10/7 = 1,4286 (c): c tem o maior resto
    expect(amounts(byShare(10, { a: 3, b: 3, c: 1 }))).toEqual([
      ['a', 4],
      ['b', 4],
      ['c', 2],
    ])
  })

  it('2:1:1 com a cota dupla em outro id mantém o mesmo critério', () => {
    expect(amounts(byShare(1001, { a: 1, b: 1, c: 2 }))).toEqual([
      ['a', 250],
      ['b', 250],
      ['c', 501],
    ])
  })

  it('empate de restos desempata por id, independente da ordem de entrada', () => {
    const ctx4 = ctxOf(['d', 'c', 'b', 'a'])
    const expected = [
      ['a', 2],
      ['b', 1],
      ['c', 1],
      ['d', 1],
    ]
    expect(amounts(byShare(5, { a: 1, b: 1, c: 1, d: 1 }), ctx4)).toEqual(expected)
    expect(amounts(byShare(5, { d: 1, c: 1, b: 1, a: 1 }), ctx4)).toEqual(expected)
  })

  it('cota zero, negativa, fracionada ou acima de 1000 é invalid_shares', () => {
    for (const shares of [0, -1, 1.5, Number.NaN, MAX_SHARES + 1, Number.MAX_SAFE_INTEGER]) {
      const result = splitExpense(byShare(100, { a: 1, b: shares }), ABC)
      expect(result).toEqual({
        ok: false,
        error: { type: 'invalid_shares', expenseId: 'e1', subject: 'b', shares },
      })
    }
  })

  it('cota exatamente no limite de 1000 aceita', () => {
    const parts = unwrap(splitExpense(byShare(MAX_CENTS, { a: MAX_SHARES, b: MAX_SHARES }), ABC))
    expect(parts.map((p) => [p.userId, p.amountCents, p.shares])).toEqual([
      ['a', MAX_CENTS / 2, MAX_SHARES],
      ['b', MAX_CENTS / 2, MAX_SHARES],
    ])
  })

  it('total no teto com cotas altas não perde precisão (BigInt interno)', () => {
    const ids = ['a', ...Array.from({ length: 99 }, (_, i) => `u${String(i).padStart(3, '0')}`)]
    const shares = Object.fromEntries(ids.map((id, i) => [id, MAX_SHARES - i]))
    const parts = unwrap(splitExpense(byShare(MAX_CENTS, shares), ctxOf(ids)))
    const sum = parts.reduce((acc, p) => acc + BigInt(p.amountCents), 0n)
    expect(sum).toBe(BigInt(MAX_CENTS))
  })

  it('a saída inclui as cotas por pessoa; em núcleo, a cota vale por membro', () => {
    const ctx = ctxOf(['a', 'b', 'c'], { a: 'h1', b: 'h1' })
    const expense: Expense = {
      id: 'e1',
      paidBy: 'a',
      amountCents: 3000,
      splitMode: 'by_share',
      participants: [
        { ...household('h1'), shares: 2 },
        { ...person('c'), shares: 2 },
      ],
    }
    expect(unwrap(splitExpense(expense, ctx))).toEqual([
      { userId: 'a', amountCents: 1000, shares: 2 },
      { userId: 'b', amountCents: 1000, shares: 2 },
      { userId: 'c', amountCents: 1000, shares: 2 },
    ])
  })

  it('limite de 100 pessoas é contado DEPOIS de expandir os núcleos', () => {
    const ids = Array.from({ length: 101 }, (_, i) => `u${String(i).padStart(3, '0')}`)
    const ctx: TripContext = {
      members: ids,
      households: new Map(ids.map((id) => [id, 'big'])),
    }
    const expense: Expense = {
      id: 'e1',
      paidBy: 'u000',
      amountCents: 1000,
      splitMode: 'by_share',
      participants: [{ ...household('big'), shares: 1 }],
    }
    // 1 participante declarado, 101 pessoas depois de expandir.
    expect(splitExpense(expense, ctx)).toEqual({
      ok: false,
      error: { type: 'too_many_participants', expenseId: 'e1', count: 101, max: 100 },
    })
    const equalBig: Expense = {
      id: 'e1',
      paidBy: 'u000',
      amountCents: 1000,
      splitMode: 'equal',
      participants: [household('big')],
    }
    expect(splitExpense(equalBig, ctx).ok).toBe(false)
    const ctx100: TripContext = { ...ctx, members: ids.slice(0, 100) }
    expect(unwrap(splitExpense(equalBig, ctx100))).toHaveLength(100)
  })
})

describe('splitExpense: validações comuns', () => {
  it('participantes vazios', () => {
    expect(splitExpense(equal(100, []), ABC)).toEqual({
      ok: false,
      error: { type: 'empty_participants', expenseId: 'e1' },
    })
  })

  it('participante duplicado', () => {
    expect(splitExpense(equal(100, ['a', 'a']), ABC)).toEqual({
      ok: false,
      error: { type: 'duplicate_participant', expenseId: 'e1', userId: 'a' },
    })
  })

  it('participante que não é membro', () => {
    expect(splitExpense(equal(100, ['a', 'x']), ABC)).toEqual({
      ok: false,
      error: { type: 'not_member', expenseId: 'e1', userId: 'x' },
    })
  })

  it('pagador que não é membro', () => {
    expect(splitExpense(equal(100, ['a'], 'x'), ABC)).toEqual({
      ok: false,
      error: { type: 'payer_not_member', expenseId: 'e1', userId: 'x' },
    })
  })

  it('total zero, negativo, fracionado, NaN ou infinito é invalid_amount', () => {
    for (const value of [0, -100, 10.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(splitExpense(equal(value, ['a']), ABC)).toEqual({
        ok: false,
        error: { type: 'invalid_amount', expenseId: 'e1', userId: null, value },
      })
    }
  })

  it('total no teto de 10^12 aceita; +1 e além é overflow, não resultado errado', () => {
    expect(splitExpense(equal(MAX_CENTS, ['a', 'b']), ABC).ok).toBe(true)
    for (const value of [MAX_CENTS + 1, Number.MAX_SAFE_INTEGER, 2 ** 60, 1e300]) {
      expect(splitExpense(equal(value, ['a', 'b']), ABC)).toEqual({
        ok: false,
        error: { type: 'overflow', expenseId: 'e1' },
      })
    }
  })
})

describe('buildExpenseSplitsPayload (contrato de p_splits das RPCs)', () => {
  const ctx = ctxOf(['a', 'b', 'c'], { a: 'h1', b: 'h1' })

  it('equal: só user_id e amount_cents, sem a chave shares', () => {
    const payload = unwrap(
      buildExpenseSplitsPayload(
        {
          id: 'e1',
          paidBy: 'a',
          amountCents: 100,
          splitMode: 'equal',
          participants: [person('c'), household('h1')],
        },
        ctx,
      ),
    )
    expect(payload).toEqual([
      { user_id: 'a', amount_cents: 34 },
      { user_id: 'b', amount_cents: 33 },
      { user_id: 'c', amount_cents: 33 },
    ])
    for (const item of payload)
      expect(Object.keys(item).sort()).toEqual(['amount_cents', 'user_id'])
  })

  it('by_amount: sem shares, partes zeradas preservadas', () => {
    const payload = unwrap(
      buildExpenseSplitsPayload(
        {
          id: 'e1',
          paidBy: 'a',
          amountCents: 500,
          splitMode: 'by_amount',
          participants: [
            { userId: 'b', amountCents: 0 },
            { userId: 'a', amountCents: 500 },
          ],
        },
        ctx,
      ),
    )
    expect(payload).toEqual([
      { user_id: 'a', amount_cents: 500 },
      { user_id: 'b', amount_cents: 0 },
    ])
  })

  it('by_share: shares inteiro 1..1000 em todas as linhas', () => {
    const payload = unwrap(
      buildExpenseSplitsPayload(
        {
          id: 'e1',
          paidBy: 'a',
          amountCents: 400,
          splitMode: 'by_share',
          participants: [
            { ...household('h1'), shares: 3 },
            { ...person('c'), shares: MAX_SHARES },
          ],
        },
        ctx,
      ),
    )
    expect(payload.map((p) => Object.keys(p).sort())).toEqual([
      ['amount_cents', 'shares', 'user_id'],
      ['amount_cents', 'shares', 'user_id'],
      ['amount_cents', 'shares', 'user_id'],
    ])
    expect(payload.map((p) => [p.user_id, p.shares])).toEqual([
      ['a', 3],
      ['b', 3],
      ['c', MAX_SHARES],
    ])
    expect(payload.reduce((acc, p) => acc + p.amount_cents, 0)).toBe(400)
  })

  it('o JSON enviado ao servidor tem exatamente as chaves esperadas', () => {
    const payload = unwrap(buildExpenseSplitsPayload(equal(10, ['a', 'b']), ctxOf(['a', 'b'])))
    expect(JSON.parse(JSON.stringify(payload))).toEqual([
      { user_id: 'a', amount_cents: 5 },
      { user_id: 'b', amount_cents: 5 },
    ])
  })

  it('propaga o erro tipado da divisão', () => {
    expect(buildExpenseSplitsPayload(equal(100, ['x']), ABC)).toEqual({
      ok: false,
      error: { type: 'not_member', expenseId: 'e1', userId: 'x' },
    })
  })

  it('respeita o teto de partes do servidor', () => {
    const ids = Array.from({ length: MAX_SPLITS }, (_, i) => `u${String(i).padStart(3, '0')}`)
    const payload = unwrap(buildExpenseSplitsPayload(equal(MAX_CENTS, ids, 'u000'), ctxOf(ids)))
    expect(payload).toHaveLength(MAX_SPLITS)
  })
  it('o payload é atribuível a Json (p_splits das RPCs), sem asserção', () => {
    const payload = unwrap(buildExpenseSplitsPayload(equal(100, ['a', 'b']), ABC))
    const asJson: Json = payload
    expect(asJson).toEqual(payload)
  })
})

describe('splitExpense: equal com pessoas fora do app', () => {
  const withExtra = (amountCents: number, ids: string[], extraPeople: number): EqualExpense => ({
    ...equal(amountCents, ids),
    extraPeople,
  })

  it('R$ 300 entre A, B e 1 pessoa de fora: só A e B saem nas partes, R$ 100 cada', () => {
    expect(amounts(withExtra(30000, ['a', 'b'], 1))).toEqual([
      ['a', 10000],
      ['b', 10000],
    ])
  })

  it('o resto de centavos vai primeiro para os membros (por id), depois para as cotas de fora', () => {
    // 100 entre 3: 34, 33 e 33 para a pessoa de fora.
    expect(amounts(withExtra(100, ['a', 'b'], 1))).toEqual([
      ['a', 34],
      ['b', 33],
    ])
    // 101 entre 2 + 2: 26, 25; fora 50 (25 + 25).
    expect(amounts(withExtra(101, ['b', 'a'], 2))).toEqual([
      ['a', 26],
      ['b', 25],
    ])
  })

  it('total menor que o número de pessoas: a parte de fora pode ser zero', () => {
    expect(amounts(withExtra(2, ['a', 'b'], 1))).toEqual([
      ['a', 1],
      ['b', 1],
    ])
  })

  it('todas as cotas (membros e de fora) diferem no máximo 1 centavo, como o banco exige', () => {
    for (const [total, extra] of [
      [1, 50],
      [9999, 7],
      [10 ** 12, 50],
      [12345, 3],
    ] as const) {
      const parts = unwrap(splitExpense(withExtra(total, ['a', 'b', 'c'], extra), ABC))
      const sum = parts.reduce((acc, p) => acc + p.amountCents, 0)
      const people = parts.length + extra
      const q = Math.floor(total / people)
      for (const p of parts) expect([q, q + 1]).toContain(p.amountCents)
      const outside = total - sum
      expect(outside).toBeGreaterThanOrEqual(extra * q)
      expect(outside).toBeLessThanOrEqual(extra * (q + 1))
    }
  })

  it('sem extraPeople (ou 0) o resultado é o mesmo de antes', () => {
    expect(amounts(withExtra(10000, ['a', 'b', 'c'], 0))).toEqual(
      amounts(equal(10000, ['a', 'b', 'c'])),
    )
  })

  it('contagem inválida: invalid_extra_people', () => {
    for (const extraPeople of [-1, 1.5, 51, Number.NaN]) {
      expect(splitExpense(withExtra(300, ['a'], extraPeople), ABC)).toEqual({
        ok: false,
        error: { type: 'invalid_extra_people', expenseId: 'e1', value: extraPeople },
      })
    }
  })

  it('o payload da RPC só leva as partes dos membros', () => {
    expect(unwrap(buildExpenseSplitsPayload(withExtra(30000, ['a', 'b'], 1), ABC))).toEqual([
      { user_id: 'a', amount_cents: 10000 },
      { user_id: 'b', amount_cents: 10000 },
    ])
  })
})
