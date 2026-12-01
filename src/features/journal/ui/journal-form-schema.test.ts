import { describe, expect, it } from 'vitest'

import {
  journalDayOptions,
  createJournalFormSchema,
  defaultJournalDay,
  emptyJournalValues,
  toJournalInput,
} from './journal-form-schema'

const WINDOW = { min: '2025-11-16', max: '2027-11-18' }
const schema = createJournalFormSchema(WINDOW)

function messages(values: { day: string; title: string; body: string }, s = schema) {
  const result = s.safeParse(values)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('createJournalFormSchema', () => {
  it('aceita um dia na janela, título opcional e texto', () => {
    const result = schema.safeParse({ day: '2026-11-17', title: '', body: 'Foi lindo.' })
    expect(result.success).toBe(true)
  })

  it('apara título e texto', () => {
    const result = schema.parse({ day: '2026-11-17', title: '  Praia ', body: '  Oi\n\n ' })
    expect(result.title).toBe('Praia')
    expect(result.body).toBe('Oi')
  })

  it('o texto é obrigatório (só espaços não vale)', () => {
    expect(messages({ day: '2026-11-17', title: '', body: '   \n ' })).toEqual([
      'Escreva a memória.',
    ])
  })

  it('limites: título 120 e texto 10000, contados depois de aparar', () => {
    expect(
      schema.safeParse({ day: '2026-11-17', title: 'a'.repeat(120), body: 'b'.repeat(10000) })
        .success,
    ).toBe(true)
    expect(messages({ day: '2026-11-17', title: 'a'.repeat(121), body: 'x' })).toEqual([
      'O título pode ter até 120 caracteres.',
    ])
    expect(messages({ day: '2026-11-17', title: '', body: 'b'.repeat(10001) })).toEqual([
      'O texto pode ter até 10000 caracteres.',
    ])
    expect(
      schema.safeParse({ day: '2026-11-17', title: '', body: `${'b'.repeat(10000)}   ` }).success,
    ).toBe(true)
  })

  it('o dia precisa estar na janela, inclusive nas pontas', () => {
    expect(schema.safeParse({ day: WINDOW.min, title: '', body: 'x' }).success).toBe(true)
    expect(schema.safeParse({ day: WINDOW.max, title: '', body: 'x' }).success).toBe(true)
    expect(messages({ day: '2025-11-15', title: '', body: 'x' })[0]).toBe(
      'Escolha um dia da viagem.',
    )
    expect(messages({ day: '2027-11-19', title: '', body: 'x' })[0]).toBe(
      'Escolha um dia da viagem.',
    )
  })

  it('dia vazio ou impossível', () => {
    expect(messages({ day: '', title: '', body: 'x' })[0]).toBe('Escolha o dia.')
    expect(messages({ day: '2026-02-31', title: '', body: 'x' })[0]).toBe('Escolha um dia válido.')
  })

  it('na edição, o dia gravado continua valendo mesmo fora da janela', () => {
    const editing = createJournalFormSchema(WINDOW, '2030-05-05')
    expect(editing.safeParse({ day: '2030-05-05', title: '', body: 'x' }).success).toBe(true)
    expect(editing.safeParse({ day: '2030-05-06', title: '', body: 'x' }).success).toBe(false)
  })

  it('sem janela, qualquer data válida passa', () => {
    const open = createJournalFormSchema(null)
    expect(open.safeParse({ day: '1999-01-01', title: '', body: 'x' }).success).toBe(true)
  })
})

describe('toJournalInput', () => {
  it('título vazio vira null', () => {
    expect(toJournalInput({ day: '2026-11-17', title: '', body: 'x' })).toEqual({
      day: '2026-11-17',
      title: null,
      body: 'x',
    })
    expect(toJournalInput({ day: '2026-11-17', title: 'T', body: 'x' }).title).toBe('T')
  })
})

describe('defaultJournalDay', () => {
  const today = new Date(2026, 10, 25)

  it('usa ?dia= quando está na janela', () => {
    expect(defaultJournalDay('2026-11-17', WINDOW, today)).toBe('2026-11-17')
  })

  it('ignora ?dia= inválido ou fora da janela e cai em hoje', () => {
    expect(defaultJournalDay('lixo', WINDOW, today)).toBe('2026-11-25')
    expect(defaultJournalDay('2030-01-01', WINDOW, today)).toBe('2026-11-25')
    expect(defaultJournalDay(null, WINDOW, today)).toBe('2026-11-25')
  })

  it('limita hoje à janela', () => {
    expect(defaultJournalDay(null, { min: '2027-01-01', max: '2027-02-01' }, today)).toBe(
      '2027-01-01',
    )
    expect(defaultJournalDay(null, { min: '2024-01-01', max: '2025-02-01' }, today)).toBe(
      '2025-02-01',
    )
    expect(defaultJournalDay(null, null, today)).toBe('2026-11-25')
  })

  it('valores iniciais vazios', () => {
    expect(emptyJournalValues('2026-11-17')).toEqual({ day: '2026-11-17', title: '', body: '' })
  })
})

describe('journalDayOptions', () => {
  it('um dia por dia da viagem, com o número', () => {
    const options = journalDayOptions({ min: '2026-11-16', max: '2026-11-18' })
    expect(options.map((option) => option.day)).toEqual(['2026-11-16', '2026-11-17', '2026-11-18'])
    expect(options[2]?.label).toMatch(/^Dia 3 · /)
  })

  it('na edição, o dia gravado fora das datas continua na lista, em ordem', () => {
    const options = journalDayOptions({ min: '2026-11-16', max: '2026-11-17' }, '2026-11-20')
    expect(options.map((option) => option.day)).toEqual(['2026-11-16', '2026-11-17', '2026-11-20'])
    expect(options[2]?.label).toMatch(/\(fora das datas\)$/)
  })

  it('sem datas válidas, sem opções (o formulário usa o campo de data)', () => {
    expect(journalDayOptions(null)).toEqual([])
  })
})
