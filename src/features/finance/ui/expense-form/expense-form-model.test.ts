import { describe, expect, it } from 'vitest'

import type { ExpenseRules, ExpenseFormRaw } from './expense-form-model'
import {
  amountDifference,
  defaultSpentOn,
  emptyParticipants,
  jointHasNoDebt,
  parseExtraPeople,
  previewSplit,
} from './expense-form-model'
import { createExpenseFormSchema } from './expense-form-schema'
import { tripDateWindow } from '@/lib/dates'
import { centsToInput } from '@/lib/money'

const A = 'a-ana'
const B = 'b-beto'
const C = 'c-caio'
const COUPLE = 'casal-1'

const rules: ExpenseRules = {
  tripStart: '2027-05-03',
  tripEnd: '2027-05-10',
  currency: 'BRL',
  ctx: {
    members: [A, B, C],
    households: new Map([
      [A, COUPLE],
      [B, COUPLE],
    ]),
  },
}

function raw(overrides: Partial<ExpenseFormRaw> = {}): ExpenseFormRaw {
  return {
    description: 'Jantar',
    amount: '300,00',
    category: 'alimentacao',
    spentOn: '2027-05-04',
    paidBy: C,
    paidByHouseholdId: '',
    splitMode: 'equal',
    participants: emptyParticipants([A, B, C], true),
    extraPeople: '0',
    ...overrides,
  }
}

function issuesOf(values: ExpenseFormRaw): { path: string; message: string }[] {
  const result = createExpenseFormSchema(rules).safeParse(values)
  if (result.success) return []
  return result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }))
}

describe('datas', () => {
  it('aceita de 1 ano antes do início a 1 ano depois do fim', () => {
    expect(tripDateWindow('2027-05-03', '2027-05-10')).toEqual({
      min: '2026-05-03',
      max: '2028-05-10',
    })
    // 29/02 num ano não bissexto vira 28/02, como o Postgres.
    expect(tripDateWindow('2028-02-29', '2028-02-29')).toEqual({
      min: '2027-02-28',
      max: '2029-02-28',
    })
  })

  it('padrão: hoje se estiver na viagem; senão o início', () => {
    expect(defaultSpentOn(new Date(2027, 4, 5, 23, 30), '2027-05-03', '2027-05-10')).toBe(
      '2027-05-05',
    )
    expect(defaultSpentOn(new Date(2027, 0, 1), '2027-05-03', '2027-05-10')).toBe('2027-05-03')
    expect(defaultSpentOn(new Date(2027, 5, 1), '2027-05-03', '2027-05-10')).toBe('2027-05-03')
  })

  it('centsToInput gera texto que o parseMoneyToCents entende', () => {
    expect(centsToInput(123456)).toBe('1234,56')
    expect(centsToInput(5)).toBe('0,05')
  })
})

describe('schema do formulário', () => {
  it('gera o p_splits do motor, em centavos, ordenado por id', () => {
    const result = createExpenseFormSchema(rules).safeParse(raw())
    expect(result.success).toBe(true)
    if (!result.success) return
    expect(result.data).toMatchObject({
      description: 'Jantar',
      amountCents: 30000,
      category: 'alimentacao',
      paidBy: C,
      splitMode: 'equal',
    })
    expect(result.data.splits).toEqual([
      { user_id: A, amount_cents: 10000 },
      { user_id: B, amount_cents: 10000 },
      { user_id: C, amount_cents: 10000 },
    ])
  })

  it('by_share leva shares no payload', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[A] = { included: true, amount: '', shares: '2' }
    const result = createExpenseFormSchema(rules).safeParse(
      raw({ splitMode: 'by_share', participants, amount: '400,00' }),
    )
    expect(result.success && result.data.splits).toEqual([
      { user_id: A, amount_cents: 20000, shares: 2 },
      { user_id: B, amount_cents: 10000, shares: 1 },
      { user_id: C, amount_cents: 10000, shares: 1 },
    ])
  })

  it('valida descrição, valor, data e categoria', () => {
    const issues = issuesOf(
      raw({ description: '  ', amount: '0', spentOn: '2030-01-01', category: 'x' }),
    )
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: 'description', message: 'Descreva a despesa.' },
        { path: 'amount', message: 'O valor precisa ser maior que zero.' },
        expect.objectContaining({ path: 'spentOn' }),
        { path: 'category', message: 'Escolha uma categoria da lista.' },
      ]),
    )
  })

  it('rejeita valor inválido, descrição longa e valor acima do limite', () => {
    expect(issuesOf(raw({ amount: 'abc' }))[0]).toMatchObject({ path: 'amount' })
    expect(issuesOf(raw({ amount: '' }))[0]).toEqual({
      path: 'amount',
      message: 'Digite o valor da despesa.',
    })
    expect(issuesOf(raw({ description: 'x'.repeat(201) }))[0]).toMatchObject({
      path: 'description',
    })
    expect(issuesOf(raw({ amount: '10.000.000.001,00' }))[0]).toMatchObject({ path: 'amount' })
  })

  it('exige ao menos uma pessoa', () => {
    expect(issuesOf(raw({ participants: emptyParticipants([A, B, C], false) }))).toEqual([
      { path: 'participants', message: 'Escolha ao menos uma pessoa para dividir.' },
    ])
  })

  it('cotas inválidas apontam para o campo da pessoa', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[B] = { included: true, amount: '', shares: '1001' }
    participants[C] = { included: true, amount: '', shares: 'x' }
    expect(issuesOf(raw({ splitMode: 'by_share', participants }))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: `participants.${B}.shares` }),
        expect.objectContaining({ path: `participants.${C}.shares` }),
      ]),
    )
  })

  it('por valor: soma diferente do total vira erro com falta/sobra', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[A] = { included: true, amount: '100,00', shares: '1' }
    participants[B] = { included: true, amount: '100,00', shares: '1' }
    const issues = issuesOf(raw({ splitMode: 'by_amount', participants }))
    expect(issues).toHaveLength(1)
    expect(issues[0]?.path).toBe('participants')
    expect(issues[0]?.message).toMatch(/Falta R\$\s100,00/)
  })

  it('por valor que fecha o total gera o payload sem shares', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[A] = { included: true, amount: '100,00', shares: '1' }
    participants[B] = { included: true, amount: '50,50', shares: '1' }
    participants[C] = { included: true, amount: '149,50', shares: '1' }
    const result = createExpenseFormSchema(rules).safeParse(
      raw({ splitMode: 'by_amount', participants }),
    )
    expect(result.success && result.data.splits).toEqual([
      { user_id: A, amount_cents: 10000 },
      { user_id: B, amount_cents: 5050 },
      { user_id: C, amount_cents: 14950 },
    ])
  })

  it('valor por pessoa com formato inválido aponta para a pessoa', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[B] = { included: true, amount: '1,234', shares: '1' }
    expect(issuesOf(raw({ splitMode: 'by_amount', participants }))).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: `participants.${B}.amount` })]),
    )
  })
})

describe('prévia', () => {
  it('R$ 300 entre casal (A, B) e C: R$ 100 cada, 2 cotas para o casal', () => {
    const preview = previewSplit(raw(), rules)
    expect(preview).toEqual({
      kind: 'ok',
      parts: [
        { userId: A, amountCents: 10000 },
        { userId: B, amountCents: 10000 },
        { userId: C, amountCents: 10000 },
      ],
      extraPeople: 0,
      outsideCents: 0,
    })
  })

  it('resto da divisão vai 1 centavo por vez em ordem estável', () => {
    const preview = previewSplit(raw({ amount: '100,00' }), rules)
    expect(preview.kind === 'ok' && preview.parts.map((p) => p.amountCents)).toEqual([
      3334, 3333, 3333,
    ])
  })

  it('incompleta sem valor ou sem pessoas', () => {
    expect(previewSplit(raw({ amount: '' }), rules).kind).toBe('incomplete')
    expect(
      previewSplit(raw({ participants: emptyParticipants([A, B, C], false) }), rules).kind,
    ).toBe('incomplete')
  })

  it('erro do motor vira mensagem em pt-BR (ex.: pagador fora da viagem)', () => {
    expect(previewSplit(raw({ paidBy: 'fora' }), rules)).toEqual({
      kind: 'error',
      message: 'Escolha quem pagou entre as pessoas da viagem.',
    })
  })

  it('amountDifference: positivo = falta, negativo = sobra', () => {
    const participants = emptyParticipants([A, B, C], true)
    participants[A] = { included: true, amount: '120,00', shares: '1' }
    expect(amountDifference(raw({ splitMode: 'by_amount', participants }), rules.ctx)).toBe(18000)
    participants[B] = { included: true, amount: '200,00', shares: '1' }
    expect(amountDifference(raw({ splitMode: 'by_amount', participants }), rules.ctx)).toBe(-2000)
  })
})

describe('pessoas fora do app', () => {
  it('parseExtraPeople: vazio é 0; inteiro de 0 a 50; o resto é inválido', () => {
    expect(parseExtraPeople('')).toBe(0)
    expect(parseExtraPeople(' 3 ')).toBe(3)
    expect(parseExtraPeople('50')).toBe(50)
    for (const value of ['51', '-1', '1,5', 'a', '100']) expect(parseExtraPeople(value)).toBeNull()
  })

  it('prévia: R$ 300 entre A, B, C e 1 de fora dá R$ 75 cada; a parte de fora soma R$ 75', () => {
    const preview = previewSplit(raw({ extraPeople: '1' }), rules)
    expect(preview).toEqual({
      kind: 'ok',
      parts: [
        { userId: A, amountCents: 7500 },
        { userId: B, amountCents: 7500 },
        { userId: C, amountCents: 7500 },
      ],
      extraPeople: 1,
      outsideCents: 7500,
    })
  })

  it('schema: envia a contagem só na divisão igual', () => {
    const equal = createExpenseFormSchema(rules).safeParse(raw({ extraPeople: '2' }))
    expect(equal.success && equal.data.extraPeople).toBe(2)
    expect(equal.success && equal.data.splits.map((s) => s.amount_cents)).toEqual([
      6000, 6000, 6000,
    ])

    const participants = emptyParticipants([A, B, C], true)
    const byShare = createExpenseFormSchema(rules).safeParse(
      raw({ splitMode: 'by_share', participants, extraPeople: '2' }),
    )
    expect(byShare.success && byShare.data.extraPeople).toBe(0)
  })

  it('schema: contagem inválida aponta para o campo', () => {
    const result = createExpenseFormSchema(rules).safeParse(raw({ extraPeople: '99' }))
    expect(result.success).toBe(false)
    if (result.success) return
    expect(result.error.issues).toEqual([
      expect.objectContaining({
        path: ['extraPeople'],
        message: 'Use um número inteiro de 0 a 50.',
      }),
    ])
  })

  it('conta conjunta: a parte de fora fica com o núcleo, então ainda não há dívida entre eles', () => {
    const r = raw({
      paidBy: A,
      paidByHouseholdId: COUPLE,
      amount: '300,00',
      participants: {
        ...emptyParticipants([A, B, C], false),
        [A]: { included: true, amount: '', shares: '1' },
        [B]: { included: true, amount: '', shares: '1' },
      },
      extraPeople: '1',
    })
    expect(jointHasNoDebt(r, rules.ctx, previewSplit(r, rules))).toBe(true)
  })
})

describe('jointHasNoDebt', () => {
  const ctx = rules.ctx
  const joint = (overrides: Partial<ExpenseFormRaw>): ExpenseFormRaw =>
    raw({
      paidBy: A,
      paidByHouseholdId: COUPLE,
      amount: '200,00',
      participants: { ...emptyParticipants([A, B, C], false), [A]: inc(), [B]: inc() },
      ...overrides,
    })
  function inc() {
    return { included: true, amount: '', shares: '1' }
  }
  const check = (r: ExpenseFormRaw) => jointHasNoDebt(r, ctx, previewSplit(r, rules))

  it('equal só entre o casal: sem dívida', () => {
    expect(check(joint({}))).toBe(true)
  })

  it('by_amount desigual (150/50): há dívida entre eles', () => {
    const r = joint({
      splitMode: 'by_amount',
      participants: {
        ...emptyParticipants([A, B, C], false),
        [A]: { included: true, amount: '150,00', shares: '1' },
        [B]: { included: true, amount: '50,00', shares: '1' },
      },
    })
    expect(check(r)).toBe(false)
  })

  it('by_share desigual (3 x 1): há dívida; cotas iguais: não', () => {
    const shares = (a: string, b: string) =>
      joint({
        splitMode: 'by_share',
        participants: {
          ...emptyParticipants([A, B, C], false),
          [A]: { included: true, amount: '', shares: a },
          [B]: { included: true, amount: '', shares: b },
        },
      })
    expect(check(shares('3', '1'))).toBe(false)
    expect(check(shares('2', '2'))).toBe(true)
  })

  it('com alguém de fora devendo, ou sem conta conjunta: false', () => {
    expect(check(joint({ participants: emptyParticipants([A, B, C], true) }))).toBe(false)
    expect(check(joint({ paidByHouseholdId: '' }))).toBe(false)
  })
})
