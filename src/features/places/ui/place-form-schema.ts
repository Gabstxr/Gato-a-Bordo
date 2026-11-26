import { z } from 'zod'

import type { PlaceInput } from '@/features/places/data/places-api'
import { PLACE_CATEGORIES } from '@/features/places/data/place-categories'
import type { PlaceView } from '@/features/places/data/place-mapper'

/** Limites iguais aos do banco (checks de `trip_places`). */
export const PLACE_NAME_MAX = 120
export const PLACE_ADDRESS_MAX = 300
export const PLACE_AREA_MAX = 120
export const PLACE_NOTES_MAX = 2000

export const placeFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Informe o nome do lugar.')
      .max(PLACE_NAME_MAX, `O nome pode ter até ${String(PLACE_NAME_MAX)} caracteres.`),
    category: z.enum(PLACE_CATEGORIES, { error: 'Escolha uma categoria da lista.' }),
    address: z
      .string()
      .trim()
      .max(PLACE_ADDRESS_MAX, `O endereço pode ter até ${String(PLACE_ADDRESS_MAX)} caracteres.`),
    area: z
      .string()
      .trim()
      .max(
        PLACE_AREA_MAX,
        `O bairro ou a cidade pode ter até ${String(PLACE_AREA_MAX)} caracteres.`,
      ),
    notes: z
      .string()
      .trim()
      .max(PLACE_NOTES_MAX, `As observações podem ter até ${String(PLACE_NOTES_MAX)} caracteres.`),
    // Vêm da busca do Google (não são campos digitados) e andam juntos.
    googlePlaceId: z.string().min(1).max(300).nullable(),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
  })
  .refine((values) => (values.lat === null) === (values.lng === null), {
    message: 'As coordenadas precisam vir juntas.',
    path: ['lat'],
  })

export type PlaceFormValues = z.infer<typeof placeFormSchema>

export function emptyPlaceValues(): PlaceFormValues {
  return {
    name: '',
    category: 'other',
    address: '',
    area: '',
    notes: '',
    googlePlaceId: null,
    lat: null,
    lng: null,
  }
}

export function valuesFromPlace(place: PlaceView): PlaceFormValues {
  return {
    name: place.name,
    category: place.category,
    address: place.address ?? '',
    area: place.area ?? '',
    notes: place.notes ?? '',
    googlePlaceId: place.googlePlaceId,
    lat: place.lat,
    lng: place.lng,
  }
}

/** Valores validados do formulário no formato da API (texto vazio vira `null`). */
export function toPlaceInput(values: PlaceFormValues): PlaceInput {
  const orNull = (text: string) => (text === '' ? null : text)
  return {
    name: values.name,
    category: values.category,
    address: orNull(values.address),
    area: orNull(values.area),
    googlePlaceId: values.googlePlaceId,
    lat: values.lat,
    lng: values.lng,
    notes: orNull(values.notes),
  }
}
