import { z } from 'zod'

import type { ItineraryInput } from '@/features/itinerary/data/itinerary-api'
import { ITINERARY_KINDS } from '@/features/itinerary/data/itinerary-kinds'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import { parseDateOnly } from '@/lib/dates'

/** Limites iguais aos do banco (checks de `itinerary_items`). */
export const ITINERARY_TITLE_MAX = 120
export const ITINERARY_LOCATION_MAX = 300
export const ITINERARY_BOOKING_REF_MAX = 120
export const ITINERARY_NOTES_MAX = 2000

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const TIME_MESSAGE = 'Informe um horário válido.'

const optionalTime = z.string().refine((value) => value === '' || TIME_PATTERN.test(value), {
  message: TIME_MESSAGE,
})

export const itineraryFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Informe o título.')
      .max(ITINERARY_TITLE_MAX, `O título pode ter até ${String(ITINERARY_TITLE_MAX)} caracteres.`),
    kind: z.enum(ITINERARY_KINDS, { error: 'Escolha um tipo da lista.' }),
    day: z.string().refine((value) => parseDateOnly(value) !== null, {
      message: 'Escolha o dia.',
    }),
    startsAt: optionalTime,
    endsAt: optionalTime,
    /** Id do lugar salvo; vazio = nenhum. */
    placeId: z.string(),
    locationText: z
      .string()
      .trim()
      .max(
        ITINERARY_LOCATION_MAX,
        `O endereço pode ter até ${String(ITINERARY_LOCATION_MAX)} caracteres.`,
      ),
    bookingRef: z
      .string()
      .trim()
      .max(
        ITINERARY_BOOKING_REF_MAX,
        `O código pode ter até ${String(ITINERARY_BOOKING_REF_MAX)} caracteres.`,
      ),
    notes: z
      .string()
      .trim()
      .max(
        ITINERARY_NOTES_MAX,
        `As observações podem ter até ${String(ITINERARY_NOTES_MAX)} caracteres.`,
      ),
  })
  .refine((values) => values.endsAt === '' || values.startsAt !== '', {
    message: 'Informe o início para definir o fim.',
    path: ['endsAt'],
  })
  .refine((values) => values.endsAt === '' || values.endsAt !== values.startsAt, {
    message: 'O fim precisa ser diferente do início.',
    path: ['endsAt'],
  })

export type ItineraryFormValues = z.infer<typeof itineraryFormSchema>

export function emptyItineraryValues(day: string): ItineraryFormValues {
  return {
    title: '',
    kind: 'activity',
    day,
    startsAt: '',
    endsAt: '',
    placeId: '',
    locationText: '',
    bookingRef: '',
    notes: '',
  }
}

export function valuesFromItem(item: ItineraryItemView): ItineraryFormValues {
  return {
    title: item.title,
    kind: item.kind,
    day: item.day,
    startsAt: item.startsAt ?? '',
    endsAt: item.endsAt ?? '',
    placeId: item.placeId ?? '',
    locationText: item.locationText ?? '',
    bookingRef: item.bookingRef ?? '',
    notes: item.notes ?? '',
  }
}

/**
 * Valores validados do formulário no formato da API (texto vazio vira `null`). Com lugar salvo,
 * o endereço livre vai como `null`; sem início, o fim também.
 */
export function toItineraryInput(values: ItineraryFormValues): ItineraryInput {
  const orNull = (text: string) => (text === '' ? null : text)
  const placeId = orNull(values.placeId)
  const startsAt = orNull(values.startsAt)
  return {
    day: values.day,
    title: values.title,
    kind: values.kind,
    startsAt,
    endsAt: startsAt === null ? null : orNull(values.endsAt),
    placeId,
    locationText: placeId === null ? orNull(values.locationText) : null,
    bookingRef: orNull(values.bookingRef),
    notes: orNull(values.notes),
  }
}
