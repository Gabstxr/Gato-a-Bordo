import { describe, expect, it } from 'vitest'

import { COVER_MAX_BYTES, coverExtension, validateCoverFile } from './cover-file'
import { TRIP_FORM_DEFAULTS, tripFormSchema, type TripFormInput } from './trip-form-schema'

function input(overrides: Partial<TripFormInput> = {}): TripFormInput {
  return {
    ...TRIP_FORM_DEFAULTS,
    title: 'Férias de julho',
    destination: 'Lisboa',
    startDate: '2027-07-01',
    endDate: '2027-07-10',
    ...overrides,
  }
}

function errorsFor(values: TripFormInput): Record<string, string[]> {
  const result = tripFormSchema.safeParse(values)
  if (result.success) return {}
  const errors: Record<string, string[]> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.join('.')
    errors[key] = [...(errors[key] ?? []), issue.message]
  }
  return errors
}

describe('tripFormSchema', () => {
  it('aceita valores válidos e converte orçamento para centavos', () => {
    const result = tripFormSchema.parse(input({ budget: '4.500,50', currency: 'EUR' }))
    expect(result).toEqual({
      title: 'Férias de julho',
      destination: 'Lisboa',
      startDate: '2027-07-01',
      endDate: '2027-07-10',
      currency: 'EUR',
      budgetCents: 450050,
    })
  })

  it('orçamento vazio vira null', () => {
    expect(tripFormSchema.parse(input({ budget: '   ' })).budgetCents).toBeNull()
  })

  it('apara os textos', () => {
    const result = tripFormSchema.parse(input({ title: '  Praia  ', destination: '\tFloripa ' }))
    expect(result.title).toBe('Praia')
    expect(result.destination).toBe('Floripa')
  })

  it('aceita viagem de um dia (fim igual ao início)', () => {
    expect(tripFormSchema.safeParse(input({ endDate: '2027-07-01' })).success).toBe(true)
  })

  it('rejeita fim antes do início, apontando o campo de fim', () => {
    const errors = errorsFor(input({ startDate: '2027-07-10', endDate: '2027-07-09' }))
    expect(errors.endDate).toEqual(['A data de fim não pode ser anterior à de início.'])
  })

  it('rejeita data impossível', () => {
    const errors = errorsFor(input({ startDate: '2027-02-30' }))
    expect(errors.startDate).toEqual(['Escolha uma data válida.'])
  })

  it('rejeita datas vazias', () => {
    const errors = errorsFor(input({ startDate: '', endDate: '' }))
    expect(errors.startDate).toBeDefined()
    expect(errors.endDate).toBeDefined()
  })

  it('rejeita textos em branco', () => {
    const errors = errorsFor(input({ title: '   ', destination: '' }))
    expect(errors.title).toEqual(['Dê um título à viagem.'])
    expect(errors.destination).toEqual(['Digite o destino.'])
  })

  it('rejeita textos com mais de 120 caracteres', () => {
    const errors = errorsFor(input({ title: 'a'.repeat(121) }))
    expect(errors.title).toBeDefined()
    expect(tripFormSchema.safeParse(input({ title: 'a'.repeat(120) })).success).toBe(true)
  })

  it.each(['-10', 'dez reais', '10,555', '1.23'])('rejeita orçamento inválido %j', (budget) => {
    const errors = errorsFor(input({ budget }))
    expect(errors.budget).toHaveLength(1)
  })

  it('orçamento só com espaços (inclusive tab) vira null', () => {
    expect(tripFormSchema.parse(input({ budget: ' \t  ' })).budgetCents).toBeNull()
  })

  it('rejeita 29/02 em ano não bissexto e aceita em ano bissexto', () => {
    expect(errorsFor(input({ startDate: '2027-02-29', endDate: '2027-03-01' })).startDate).toEqual([
      'Escolha uma data válida.',
    ])
    expect(
      tripFormSchema.safeParse(input({ startDate: '2028-02-29', endDate: '2028-03-01' })).success,
    ).toBe(true)
  })

  it('mostra o erro de datas mesmo com outro campo inválido', () => {
    const errors = errorsFor(input({ title: '', startDate: '2027-07-10', endDate: '2027-07-01' }))
    expect(errors.title).toBeDefined()
    expect(errors.endDate).toEqual(['A data de fim não pode ser anterior à de início.'])
  })

  describe('moeda sem casas decimais (CLP)', () => {
    it('aceita valor inteiro e guarda em centavos (×100)', () => {
      const result = tripFormSchema.parse(input({ currency: 'CLP', budget: '150.000' }))
      expect(result.budgetCents).toBe(15000000)
    })

    it('aceita ",00"', () => {
      expect(tripFormSchema.parse(input({ currency: 'CLP', budget: '1.500,00' })).budgetCents).toBe(
        150000,
      )
    })

    it('recusa centavos, com mensagem clara no campo de orçamento', () => {
      const errors = errorsFor(input({ currency: 'CLP', budget: '1.500,50' }))
      expect(errors.budget).toEqual([
        'Esta moeda não usa centavos. Digite um valor inteiro (ex.: 150.000).',
      ])
    })

    it('o mesmo valor com centavos é aceito em BRL', () => {
      expect(tripFormSchema.parse(input({ currency: 'BRL', budget: '1.500,50' })).budgetCents).toBe(
        150050,
      )
    })
  })

  it('rejeita moeda fora da lista', () => {
    const result = tripFormSchema.safeParse({ ...input(), currency: 'JPY' })
    expect(result.success).toBe(false)
  })
})

describe('validação da capa', () => {
  it('aceita JPEG, PNG e WebP até 5 MB', () => {
    expect(validateCoverFile({ type: 'image/jpeg', size: COVER_MAX_BYTES })).toBeNull()
    expect(validateCoverFile({ type: 'image/png', size: 1 })).toBeNull()
    expect(validateCoverFile({ type: 'image/webp', size: 1 })).toBeNull()
  })

  it('rejeita outros tipos e arquivos grandes', () => {
    expect(validateCoverFile({ type: 'image/gif', size: 1 })).toMatch(/JPEG, PNG ou WebP/)
    expect(validateCoverFile({ type: 'image/png', size: COVER_MAX_BYTES + 1 })).toMatch(/5 MB/)
  })

  it('escolhe a extensão pelo tipo', () => {
    expect(coverExtension({ type: 'image/jpeg' })).toBe('jpg')
    expect(coverExtension({ type: 'image/webp' })).toBe('webp')
    expect(coverExtension({ type: 'text/plain' })).toBeNull()
  })
})
