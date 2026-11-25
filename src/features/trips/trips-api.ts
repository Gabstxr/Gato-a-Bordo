import { reportError } from '@/lib/report-error'
import { failureReasonFromStatus, type FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { mapTripRow, mapTripRows, type TripRow } from './trip-mapper'
import type { TripFormValues } from './trip-form-schema'
import { coverExtension } from './trip-form-schema'
import type { CoverChoice, Trip } from './types'

export const TRIP_COVERS_BUCKET = 'trip-covers'
/** Validade das URLs assinadas das capas (segundos). */
const COVER_URL_TTL = 60 * 60

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

type TripsTable = Database['public']['Tables']['trips']

/** Colunas que o cliente pode inserir (sem `created_by`: o default é `auth.uid()`). */
export type TripInsert = Pick<
  TripsTable['Insert'],
  | 'title'
  | 'destination'
  | 'start_date'
  | 'end_date'
  | 'currency'
  | 'budget_cents'
  | 'cover_url'
  | 'cover_credit_name'
  | 'cover_credit_url'
>

/** Colunas que o cliente pode atualizar (GRANT de coluna na migration). */
export type TripUpdate = Partial<
  Pick<
    TripsTable['Update'],
    'title' | 'destination' | 'start_date' | 'end_date' | 'currency' | 'budget_cents' | 'cover_path'
  >
>

/** URLs assinadas para os `cover_path` informados. Falhas de assinatura são ignoradas. */
async function signCoverUrls(
  client: TripbookClient,
  rows: readonly TripRow[],
): Promise<Map<string, string>> {
  const paths = [...new Set(rows.flatMap((row) => (row.cover_path ? [row.cover_path] : [])))]
  const urls = new Map<string, string>()
  if (paths.length === 0) return urls

  try {
    const { data, error } = await client.storage
      .from(TRIP_COVERS_BUCKET)
      .createSignedUrls(paths, COVER_URL_TTL)
    if (error || !data) {
      reportError(error, 'trips:sign-covers')
      return urls
    }
    for (const item of data) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl)
    }
  } catch (error) {
    // Sem capa não é motivo para esconder a viagem: mostramos o placeholder.
    reportError(error, 'trips:sign-covers')
  }
  return urls
}

/** Viagens visíveis ao usuário (a RLS filtra por membro), por data de início. */
export async function fetchTrips(client: TripbookClient): Promise<Trip[]> {
  const { data, error } = await client
    .from('trips')
    .select('*')
    .order('start_date', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw new Error('Falha ao buscar viagens', { cause: error })
  const covers = await signCoverUrls(client, data)
  return mapTripRows(data, covers)
}

/** Uma viagem pelo id, ou `null` se não existir ou não for visível ao usuário. */
export async function fetchTrip(client: TripbookClient, tripId: string): Promise<Trip | null> {
  const { data, error } = await client.from('trips').select('*').eq('id', tripId).maybeSingle()
  if (error) throw new Error('Falha ao buscar a viagem', { cause: error })
  if (!data) return null
  const covers = await signCoverUrls(client, [data])
  return mapTripRow(data, data.cover_path ? covers.get(data.cover_path) : undefined)
}

/**
 * `network`: a requisição não chegou ao servidor (a viagem pode ou não ter sido criada).
 * `server`: o servidor respondeu recusando (validação, permissão, erro interno).
 */
export type CreateTripFailure = FailureReason

export type CreateTripResult =
  | { ok: true; tripId: string; coverUploadFailed: boolean }
  | { ok: false; reason: CreateTripFailure }

/**
 * Cria a viagem. Capa de arquivo: envia para `<id>/cover.<ext>` e grava `cover_path`. Capa do
 * Unsplash: grava `cover_url` e o crédito no próprio insert (hotlink, sem copiar para o Storage).
 * Se o envio da capa falhar, a viagem continua criada (`coverUploadFailed: true`).
 */
export async function createTrip(
  client: TripbookClient,
  values: TripFormValues,
  cover: CoverChoice | null,
): Promise<CreateTripResult> {
  const insert: TripInsert = {
    title: values.title,
    destination: values.destination,
    start_date: values.startDate,
    end_date: values.endDate,
    currency: values.currency,
    budget_cents: values.budgetCents,
  }
  if (cover?.kind === 'unsplash') {
    insert.cover_url = cover.photo.imageUrl
    insert.cover_credit_name = cover.photo.photographerName
    insert.cover_credit_url = cover.photo.photographerUrl
  }

  let tripId: string
  try {
    const { data, error, status } = await client.from('trips').insert(insert).select().single()
    if (error) {
      reportError(error, 'trips:create')
      return { ok: false, reason: failureReasonFromStatus(status) }
    }
    tripId = data.id
  } catch (error) {
    reportError(error, 'trips:create')
    return { ok: false, reason: 'network' }
  }

  const coverUploadFailed =
    cover?.kind === 'file' ? !(await uploadCover(client, tripId, cover.file)) : false
  return { ok: true, tripId, coverUploadFailed }
}

/** Envia a capa e grava `cover_path`. Retorna `false` se qualquer etapa falhar. */
async function uploadCover(client: TripbookClient, tripId: string, cover: File): Promise<boolean> {
  const extension = coverExtension(cover)
  if (!extension) return false
  // O id exatamente como o banco devolveu (uuid em minúsculas): a constraint exige `<id>/`.
  const path = `${tripId}/cover.${extension}`
  const bucket = client.storage.from(TRIP_COVERS_BUCKET)

  try {
    const upload = await bucket.upload(path, cover, { contentType: cover.type, upsert: false })
    if (upload.error) {
      reportError(upload.error, 'trips:cover-upload')
      return false
    }
  } catch (error) {
    reportError(error, 'trips:cover-upload')
    return false
  }

  try {
    const update: TripUpdate = { cover_path: path }
    const { error } = await client.from('trips').update(update).eq('id', tripId)
    if (!error) return true
    reportError(error, 'trips:cover-path')
  } catch (error) {
    reportError(error, 'trips:cover-path')
  }

  // A imagem subiu mas não ficou ligada à viagem: remove para não deixar objeto órfão
  // (e para que uma nova tentativa com `upsert: false` não esbarre no arquivo antigo).
  try {
    const removal = await bucket.remove([path])
    if (removal.error) reportError(removal.error, 'trips:cover-cleanup')
  } catch (error) {
    reportError(error, 'trips:cover-cleanup')
  }
  return false
}
