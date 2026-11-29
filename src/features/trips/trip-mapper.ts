import type { Tables } from '@/types/database'

import type { Trip, TripCover } from './types'

export type TripRow = Tables<'trips'>

/** Capa da linha: foto do Unsplash (com crédito) ou a URL assinada do arquivo, se houver. */
function mapCover(row: TripRow, signedUrl: string | undefined): TripCover | undefined {
  // O banco garante crédito junto de `cover_url`; sem ele, a foto não é exibida.
  if (row.cover_url && row.cover_credit_name && row.cover_credit_url) {
    return {
      kind: 'unsplash',
      url: row.cover_url,
      credit: { name: row.cover_credit_name, url: row.cover_credit_url },
    }
  }
  if (signedUrl && row.cover_path) return { kind: 'storage', url: signedUrl, path: row.cover_path }
  return undefined
}

/**
 * Converte a linha de `trips` (snake_case) no modelo da interface. Função pura.
 * `signedCoverUrl` é a URL assinada do `cover_path`, quando a viagem tem capa enviada.
 */
export function mapTripRow(row: TripRow, signedCoverUrl?: string): Trip {
  const trip: Trip = {
    id: row.id,
    title: row.title,
    destination: row.destination,
    startDate: row.start_date,
    endDate: row.end_date,
    currency: row.currency,
    budgetCents: row.budget_cents,
  }
  const cover = mapCover(row, signedCoverUrl)
  if (cover) trip.cover = cover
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
