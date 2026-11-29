import { z } from 'zod'

import type { ItineraryInput } from '@/features/itinerary/data/itinerary-api'
import { isItineraryKind } from '@/features/itinerary/data/itinerary-kinds'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import { parseDateOnly } from '@/lib/dates'

/** Limites iguais aos do banco (checks de `itinerary_items`). */
export const ITINERARY_TITLE_MAX = 120
export const ITINERARY_LOCATION_MAX = 300
export const ITINERARY_BOOKING_REF_MAX = 120
export const ITINERARY_NOTES_MAX = 2000
export const ITINERARY_KIND_LABEL_MAX = 40

/** Valor do select de tipo para "Novo tipo…". */
export const NEW_KIND = '__novo__'
/** Prefixo do valor do select para um tipo personalizado já usado (`custom:Show`). */
const CUSTOM_PREFIX = 'custom:'

/** Valor do select para um tipo personalizado já usado na viagem. */
export function customKindValue(label: string): string {
  return CUSTOM_PREFIX + label
}

/** Tipos personalizados já usados nos itens, sem repetir (ignora maiúsculas), em ordem alfabética. */
export function customKindsOf(items: readonly { kindLabel: string | null }[]): string[] {
  const seen = new Map<string, string>()
  for (const { kindLabel } of items) {
    if (kindLabel && !seen.has(kindLabel.toLocaleLowerCase('pt-BR'))) {
      seen.set(kindLabel.toLocaleLowerCase('pt-BR'), kindLabel)
    }
  }
  return [...seen.values()].toSorted((a, b) => a.localeCompare(b, 'pt-BR'))
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const TIME_MESSAGE = 'Escolha um horário válido.'

const optionalTime = z.string().refine((value) => value === '' || TIME_PATTERN.test(value), {
  message: TIME_MESSAGE,
})

export const itineraryFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Digite o título.')
      .max(ITINERARY_TITLE_MAX, `O título pode ter até ${String(ITINERARY_TITLE_MAX)} caracteres.`),
    /** Tipo fixo, `custom:<nome>` ou `NEW_KIND`. */
    kind: z
      .string()
      .refine(
        (value) =>
          isItineraryKind(value) ||
          value === NEW_KIND ||
          (value.startsWith(CUSTOM_PREFIX) && value.length > CUSTOM_PREFIX.length),
        { message: 'Escolha um tipo da lista.' },
      ),
    /** Nome do tipo novo (só com `kind = NEW_KIND`). */
    newKind: z.string().trim(),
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
  .refine((values) => values.kind !== NEW_KIND || values.newKind !== '', {
    message: 'Dê um nome ao tipo novo.',
    path: ['newKind'],
  })
  .refine(
    (values) => values.kind !== NEW_KIND || values.newKind.length <= ITINERARY_KIND_LABEL_MAX,
    {
      message: `O nome do tipo pode ter até ${String(ITINERARY_KIND_LABEL_MAX)} caracteres.`,
      path: ['newKind'],
    },
  )
  .refine((values) => values.endsAt === '' || values.startsAt !== '', {
    message: 'Escolha o início antes do fim.',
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
    newKind: '',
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
    kind: item.kindLabel ? customKindValue(item.kindLabel) : item.kind,
    newKind: '',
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
  const custom =
    values.kind === NEW_KIND
      ? values.newKind
      : values.kind.startsWith(CUSTOM_PREFIX)
        ? values.kind.slice(CUSTOM_PREFIX.length)
        : null
  return {
    day: values.day,
    title: values.title,
    kind: custom === null && isItineraryKind(values.kind) ? values.kind : 'other',
    kindLabel: custom,
    startsAt,
    endsAt: startsAt === null ? null : orNull(values.endsAt),
    placeId,
    locationText: placeId === null ? orNull(values.locationText) : null,
    bookingRef: orNull(values.bookingRef),
    notes: orNull(values.notes),
  }
}
