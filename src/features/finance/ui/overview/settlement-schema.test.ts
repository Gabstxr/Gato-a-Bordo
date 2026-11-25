import { describe, expect, it } from 'vitest'

import { MAX_CENTS } from '@/features/finance'

import { centsToInput } from '@/lib/money'

import { createSettlementFormSchema } from './settlement-schema'

const WINDOW = { min: '2025-11-01', max: '2027-11-20' }

function parse(
  overrides: Record<string, string>,
  options: { suggestedCents?: number | null; dateWindow?: typeof WINDOW | null } = {},
) {
  const schema = createSettlementFormSchema({
    currency: 'BRL',
    suggestedCents: options.suggestedCents ?? null,
    dateWindow: options.dateWindow === undefined ? WINDOW : options.dateWindow,
  })
  return schema.safeParse({
    fromUserId: 'a',
    toUserId: 'b',
    amount: '10,00',
    paidAt: '2026-11-10',
    note: '',
    ...overrides,
  })
}

function messages(result: ReturnType<typeof parse>): string[] {
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('createSettlementFormSchema', () => {
  it('aceita um pagamento válido, em centavos', () => {
    const result = parse({ amount: '1.234,56' })
    expect(result.success && result.data.amount).toBe(123456)
  })

  it('valor digitado acima de MAX_CENTS é recusado com o limite na mensagem', () => {
    const result = parse({ amount: centsToInput(MAX_CENTS + 1) })
    expect(messages(result)).toEqual([expect.stringMatching(/^O valor passa do limite de R\$/)])
    expect(parse({ amount: centsToInput(MAX_CENTS) }).success).toBe(true)
  })

  it('só o valor sugerido (inalterado) pode passar de MAX_CENTS', () => {
    const suggested = 2 * MAX_CENTS + 500
    const options = { suggestedCents: suggested }
    expect(parse({ amount: centsToInput(suggested) }, options).success).toBe(true)
    expect(parse({ amount: centsToInput(suggested + 1) }, options).success).toBe(false)
  })

  it('a data precisa estar na janela da viagem', () => {
    expect(parse({ paidAt: '2025-11-01' }).success).toBe(true)
    expect(parse({ paidAt: '2027-11-20' }).success).toBe(true)
    expect(messages(parse({ paidAt: '2025-10-31' }))).toEqual([
      expect.stringContaining('Use uma data entre 01/11/2025 e 20/11/2027'),
    ])
    expect(parse({ paidAt: '2027-11-21' }).success).toBe(false)
    expect(parse({ paidAt: '2040-01-01' }, { dateWindow: null }).success).toBe(true)
  })
})
