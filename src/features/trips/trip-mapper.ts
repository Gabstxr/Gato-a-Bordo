import type { Tables } from '@/types/database'

import type { Trip } from './types'

export type TripRow = Tables<'trips'>

/** Converte a linha de `trips` (snake_case) no modelo da interface. Função pura. */
export function mapTripRow(row: TripRow, coverUrl?: string): Trip {
  const trip: Trip = {
    id: row.id,
    title: row.title,
    destination: row.destination,
    startDate: row.start_date,
    endDate: row.end_date,
    currency: row.currency,
    budgetCents: row.budget_cents,
  }
  if (coverUrl) trip.coverUrl = coverUrl
  return trip
}

/** Converte várias linhas, buscando a URL da capa de cada uma pelo `cover_path`. */
export function mapTripRows(
  rows: readonly TripRow[],
  coverUrls: ReadonlyMap<string, string>,
): Trip[] {
  return rows.map((row) =>
    mapTripRow(row, row.cover_path ? coverUrls.get(row.cover_path) : undefined),
  )
}
