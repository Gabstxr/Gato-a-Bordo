import type { UnsplashPhoto } from '@/lib/unsplash'

/**
 * Viagem, como a interface a consome (camelCase).
 * A linha do banco (`Tables<'trips'>`, de src/types/database.ts) é convertida por
 * `mapTripRow` em `trip-mapper.ts`.
 */
export interface Trip {
  id: string
  title: string
  destination: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  /** Código ISO 4217 (ex.: `BRL`). */
  currency: string
  /** Orçamento em centavos, ou `null` quando não definido. */
  budgetCents: number | null
  /** Capa da viagem, ou ausente quando não há (a interface mostra o placeholder). */
  cover?: TripCover
}

/** Capa: arquivo no bucket `trip-covers` (URL assinada, temporária) ou foto do Unsplash. */
export type TripCover =
  /** `path`: objeto no bucket (`<trip_id>/<arquivo>`), para trocar ou apagar a capa. */
  | { kind: 'storage'; url: string; path: string }
  | { kind: 'unsplash'; url: string; credit: PhotoCredit }

/** Crédito obrigatório da foto do Unsplash (links já com UTM). */
export interface PhotoCredit {
  name: string
  url: string
}

/** Capa escolhida no formulário da viagem. */
export type CoverChoice = { kind: 'file'; file: File } | { kind: 'unsplash'; photo: UnsplashPhoto }
