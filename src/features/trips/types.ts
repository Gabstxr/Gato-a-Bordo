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
  /** URL assinada (temporária) da capa no bucket `trip-covers`. */
  coverUrl?: string
}
