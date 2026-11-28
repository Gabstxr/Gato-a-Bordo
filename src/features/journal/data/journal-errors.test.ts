import { describe, expect, it } from 'vitest'

import { journalErrorMessage, parseJournalError, type JournalErrorKey } from './journal-errors'

describe('parseJournalError', () => {
  it('reconhece as mensagens estáveis do banco', () => {
    expect(parseJournalError({ code: 'P0001', message: 'journal_day_out_of_window' })).toBe(
      'day_out_of_window',
    )
    expect(parseJournalError({ code: 'P0001', message: ' too_many_journal_entries \n' })).toBe(
      'too_many_entries',
    )
    expect(parseJournalError({ code: 'P0001', message: 'journal_invalid_photo_path' })).toBe(
      'invalid_photo_path',
    )
  })

  it('42501, campo imutável e RLS viram permissão', () => {
    expect(parseJournalError({ code: '42501', message: 'permission denied for table' })).toBe(
      'not_allowed',
    )
    expect(
      parseJournalError({
        code: '42501',
        message: 'new row violates row-level security policy for table "journal_entries"',
      }),
    ).toBe('not_allowed')
    expect(parseJournalError({ code: '42501', message: 'journal_immutable_field' })).toBe(
      'not_allowed',
    )
  })

  it('23505 na chave primária é "já criada"; em outra constraint, desconhecido', () => {
    expect(
      parseJournalError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "journal_entries_pkey"',
      }),
    ).toBe('already_created')
    expect(
      parseJournalError({ code: '23505', message: 'violates unique constraint "outra"' }),
    ).toBe('unknown')
    expect(parseJournalError({ code: '23505' })).toBe('unknown')
  })

  it('23514 (checks) vira invalid_data', () => {
    expect(parseJournalError({ code: '23514', message: 'violates check constraint' })).toBe(
      'invalid_data',
    )
  })

  it('o resto vira unknown', () => {
    expect(parseJournalError({ code: 'P0001', message: 'algo_novo' })).toBe('unknown')
    expect(parseJournalError({})).toBe('unknown')
    expect(parseJournalError(null)).toBe('unknown')
    expect(parseJournalError(undefined)).toBe('unknown')
  })
})

describe('journalErrorMessage', () => {
  it('too_many_entries cita o limite', () => {
    expect(journalErrorMessage('server', 'too_many_entries')).toMatch(/1000 memórias/)
  })

  const KEYS: readonly Exclude<JournalErrorKey, 'unknown'>[] = [
    'day_out_of_window',
    'too_many_entries',
    'invalid_photo_path',
    'invalid_data',
    'already_created',
    'not_allowed',
    'not_allowed_or_missing',
  ]

  it.each(KEYS)('%s tem mensagem própria, em pt-BR e sem o código cru', (key) => {
    const message = journalErrorMessage('server', key)
    expect(message.length).toBeGreaterThan(10)
    expect(message).not.toContain(key)
    expect(message).toBe(journalErrorMessage('network', key))
  })

  it('unknown diferencia rede de recusa do servidor', () => {
    expect(journalErrorMessage('network', 'unknown')).toMatch(/conexão/)
    expect(journalErrorMessage('server', 'unknown')).toMatch(/recusou/)
  })
})
