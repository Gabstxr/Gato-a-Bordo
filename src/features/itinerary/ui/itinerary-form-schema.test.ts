import { describe, expect, it } from 'vitest'

import {
  emptyItineraryValues,
  itineraryFormSchema,
  toItineraryInput,
  type ItineraryFormValues,
} from './itinerary-form-schema'

function values(overrides: Partial<ItineraryFormValues> = {}): ItineraryFormValues {
  return { ...emptyItineraryValues('2026-11-16'), title: 'Voo', ...overrides }
}

function messages(input: unknown): string[] {
  const result = itineraryFormSchema.safeParse(input)
  return result.success ? [] : result.error.issues.map((issue) => issue.message)
}

describe('itineraryFormSchema', () => {
  it('aceita o mínimo: título, tipo e dia', () => {
    expect(itineraryFormSchema.safeParse(values()).success).toBe(true)
  })

  it('título: obrigatório (após aparar) e até 120 caracteres', () => {
    expect(messages(values({ title: '   ' }))).toContain('Informe o título.')
    expect(itineraryFormSchema.safeParse(values({ title: 'a'.repeat(120) })).success).toBe(true)
    expect(messages(values({ title: 'a'.repeat(121) }))).toContain(
      'O título pode ter até 120 caracteres.',
    )
  })

  it('limites de endereço (300), reserva (120) e observações (2000)', () => {
    expect(messages(values({ locationText: 'a'.repeat(301) }))).toHaveLength(1)
    expect(messages(values({ bookingRef: 'a'.repeat(121) }))).toHaveLength(1)
    expect(messages(values({ notes: 'a'.repeat(2001) }))).toHaveLength(1)
    expect(
      itineraryFormSchema.safeParse(
        values({
          locationText: 'a'.repeat(300),
          bookingRef: 'a'.repeat(120),
          notes: 'a'.repeat(2000),
        }),
      ).success,
    ).toBe(true)
  })

  it('tipo e dia inválidos', () => {
    expect(messages({ ...values(), kind: 'viagem' })).toHaveLength(1)
    expect(messages(values({ day: '' }))).toContain('Escolha o dia.')
    expect(messages(values({ day: '2026-02-31' }))).toContain('Escolha o dia.')
  })

  it('fim sem início dá erro no campo do fim', () => {
    const result = itineraryFormSchema.safeParse(values({ startsAt: '', endsAt: '10:00' }))
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['endsAt'])
      expect(result.error.issues[0]?.message).toBe('Informe o início para definir o fim.')
    }
  })

  it('fim igual ao início dá erro no campo do fim', () => {
    const result = itineraryFormSchema.safeParse(values({ startsAt: '10:00', endsAt: '10:00' }))
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['endsAt'])
      expect(result.error.issues[0]?.message).toBe('O fim precisa ser diferente do início.')
    }
  })

  it('fim menor que o início é válido (dia seguinte); horário malformado não', () => {
    expect(
      itineraryFormSchema.safeParse(values({ startsAt: '22:00', endsAt: '06:00' })).success,
    ).toBe(true)
    expect(messages(values({ startsAt: '25:00' }))).toContain('Informe um horário válido.')
  })
})

describe('toItineraryInput', () => {
  it('texto vazio vira null', () => {
    expect(toItineraryInput(values())).toEqual({
      day: '2026-11-16',
      title: 'Voo',
      kind: 'activity',
      startsAt: null,
      endsAt: null,
      placeId: null,
      locationText: null,
      bookingRef: null,
      notes: null,
    })
  })

  it('lugar salvo zera o endereço livre', () => {
    const input = toItineraryInput(values({ placeId: 'p1', locationText: 'Rua X' }))
    expect(input.placeId).toBe('p1')
    expect(input.locationText).toBeNull()
  })

  it('sem lugar, o endereço vai', () => {
    expect(toItineraryInput(values({ locationText: 'Rua X' })).locationText).toBe('Rua X')
  })

  it('sem início, o fim também vai como null', () => {
    expect(toItineraryInput(values({ startsAt: '', endsAt: '10:00' })).endsAt).toBeNull()
    expect(toItineraryInput(values({ startsAt: '09:00', endsAt: '10:00' })).endsAt).toBe('10:00')
  })
})
