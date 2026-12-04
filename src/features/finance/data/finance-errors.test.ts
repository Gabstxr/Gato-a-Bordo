import { describe, expect, it } from 'vitest'

import { financeErrorMessage, parseFinanceError, type FinanceErrorKey } from './finance-errors'

const STABLE_MESSAGES: readonly FinanceErrorKey[] = [
  'not_authenticated',
  'not_trip_editor',
  'invalid_amount',
  'invalid_description',
  'invalid_category',
  'invalid_spent_on',
  'invalid_split_mode',
  'invalid_splits',
  'invalid_split_amount',
  'invalid_split_shares',
  'duplicate_split_user',
  'expense_not_found',
  'paid_by_not_member',
  'split_user_not_member',
  'split_sum_mismatch',
  'split_not_equal',
  'household_full',
  'invalid_paid_at',
  'expense_splits_inconsistent',
  'member_has_finance',
  'household_not_found',
  'paid_by_not_in_household',
  'household_has_joint_expenses',
  'role_change_not_allowed',
  'too_many_expenses',
  'too_many_settlements',
  'too_many_settlements_by_user',
  'currency_locked',
  'too_many_households',
  'invalid_extra_people',
]

describe('parseFinanceError', () => {
  it.each(STABLE_MESSAGES)('reconhece a mensagem estável %s', (message) => {
    expect(parseFinanceError({ message, code: 'P0001' })).toBe(message)
    expect(parseFinanceError({ message: `  ${message} \n` })).toBe(message)
  })

  it('23505 vira nome de núcleo duplicado', () => {
    expect(
      parseFinanceError({
        code: '23505',
        message: 'duplicate key value violates unique constraint',
      }),
    ).toBe('duplicate_household_name')
  })

  it('23502 (banco sem a migration do nome opcional) pede um nome', () => {
    expect(
      parseFinanceError({
        code: '23502',
        message: 'null value in column "name" violates not-null constraint',
      }),
    ).toBe('household_name_required')
  })

  it('42501 sem mensagem conhecida é recusa genérica; com mensagem conhecida, a mensagem vence', () => {
    expect(parseFinanceError({ code: '42501', message: 'permission denied for table' })).toBe(
      'not_allowed',
    )
    expect(parseFinanceError({ code: '42501', message: 'not_trip_editor' })).toBe('not_trip_editor')
  })

  it('mensagens desconhecidas, vazias ou ausentes viram unknown', () => {
    expect(parseFinanceError({ code: 'P0001', message: 'algo_novo' })).toBe('unknown')
    expect(parseFinanceError({})).toBe('unknown')
    expect(parseFinanceError(null)).toBe('unknown')
    expect(parseFinanceError(undefined)).toBe('unknown')
  })
})

describe('financeErrorMessage', () => {
  const ALL_KEYS: readonly FinanceErrorKey[] = [
    ...STABLE_MESSAGES,
    'duplicate_household_name',
    'not_allowed',
    'not_allowed_or_missing',
  ]

  it.each(ALL_KEYS)('%s tem mensagem própria, em pt-BR e sem o código cru', (key) => {
    const message = financeErrorMessage('server', key)
    expect(message.length).toBeGreaterThan(20)
    expect(message).not.toContain(key)
    expect(message).toBe(financeErrorMessage('network', key))
  })

  it('unknown diferencia rede de recusa do servidor', () => {
    expect(financeErrorMessage('network', 'unknown')).toMatch(/conexão/)
    expect(financeErrorMessage('server', 'unknown')).toMatch(/recusou/)
  })
})
