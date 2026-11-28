import { assertComplete } from '@/lib/incomplete-data'
import { reportError } from '@/lib/report-error'
import { sanitizeImage, type SanitizeFailureReason } from '@/lib/sanitize-image'
import { failureReasonFromStatus, type FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { mapTripRow, mapTripRows, type TripRow } from './trip-mapper'
import type { TripFormValues } from './trip-form-schema'
import { COVER_MAX_BYTES, coverExtension } from './trip-form-schema'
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
  | 'id'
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
    | 'title'
    | 'destination'
    | 'start_date'
    | 'end_date'
    | 'currency'
    | 'budget_cents'
    | 'cover_path'
    | 'cover_url'
    | 'cover_credit_name'
    | 'cover_credit_url'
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
  const { data, error, count } = await client
    .from('trips')
    .select('*', { count: 'exact' })
    .order('start_date', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw new Error('Falha ao buscar viagens', { cause: error })
  assertComplete({ data, count }, 'as viagens')
  const covers = await signCoverUrls(client, data)
  return mapTripRows(data, covers)
}

/** Viagem resumida para menus (sem capa: não assina URLs). */
export interface TripLink {
  id: string
  title: string
}

/** Viagens do usuário só com id e título, na mesma ordem de `fetchTrips`. */
export async function fetchTripLinks(client: TripbookClient): Promise<TripLink[]> {
  const { data, error, count } = await client
    .from('trips')
    .select('id, title', { count: 'exact' })
    .order('start_date', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw new Error('Falha ao buscar viagens', { cause: error })
  assertComplete({ data, count }, 'as viagens')
  return data.map(({ id, title }) => ({ id, title }))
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

/** Erro do banco que a tela sabe explicar. */
export type CreateTripCode = 'too_many_trips'

/** Por que a capa não subiu: imagem recusada na validação, limite do servidor ou falha genérica. */
export type CoverFailureCode = 'invalid_image' | 'too_many_cover_uploads' | 'failed'

export const CREATE_TRIP_MESSAGES: Record<CreateTripCode, string> = {
  too_many_trips: 'Você chegou a 200 viagens, o limite. Apague uma para criar outra.',
}

export const COVER_FAILURE_MESSAGES: Record<CoverFailureCode, string> = {
  invalid_image: 'Esta imagem não serve. Use JPEG, PNG ou WebP.',
  too_many_cover_uploads: 'Capas demais enviadas. Use uma do Unsplash ou tente mais tarde.',
  failed: 'A foto não subiu. A viagem foi salva com a capa desenhada.',
}

/** Mensagem do campo da capa quando a imagem é recusada na preparação (antes de criar a viagem). */
export const COVER_REJECTED_MESSAGES: Record<SanitizeFailureReason, string> = {
  unsupported_type: 'Escolha uma imagem JPEG, PNG ou WebP.',
  type_mismatch: 'Este arquivo não é a imagem que parece. Escolha outra. A viagem não foi criada.',
  reencode_failed:
    'Não deu para usar a imagem. Tente outra ou tire a capa. A viagem não foi criada.',
  too_large: 'A imagem passou de 5 MB. Escolha uma menor. A viagem não foi criada.',
}

export type CreateTripResult =
  | { ok: true; tripId: string; coverUploadFailed: boolean; coverFailure?: CoverFailureCode }
  | { ok: false; reason: CreateTripFailure; code?: CreateTripCode }
  /** A capa escolhida não passou na sanitização: nada foi criado. */
  | { ok: false; reason: 'cover_rejected'; cover: SanitizeFailureReason }

/**
 * Cria a viagem com o `tripId` gerado no cliente (`crypto.randomUUID()`), o mesmo em toda
 * tentativa da mesma criação.
 * - 23505 em `trips_pkey` = reenvio da mesma criação (o envio anterior gravou, mas a resposta se
 *   perdeu): regrava os campos com os valores atuais e segue. Se a linha não for visível (id de
 *   outra pessoa), é falha do tipo "server".
 * - Capa de arquivo: é sanitizada ANTES (se recusada, a viagem não é criada); depois envia para
 *   `<id>/cover.<ext>` e grava `cover_path`. Capa do Unsplash: grava `cover_url` e o crédito no
 *   próprio insert (hotlink, sem copiar para o Storage). Se o envio da capa falhar, a viagem
 *   continua criada (`coverUploadFailed: true`).
 */
export async function createTrip(
  client: TripbookClient,
  tripId: string,
  values: TripFormValues,
  cover: CoverChoice | null,
): Promise<CreateTripResult> {
  let coverFile: File | null = null
  if (cover?.kind === 'file') {
    const sanitized = await sanitizeImage(cover.file, { maxBytes: COVER_MAX_BYTES })
    if (!sanitized.ok) return { ok: false, reason: 'cover_rejected', cover: sanitized.reason }
    coverFile = sanitized.file
  }

  const unsplash = cover?.kind === 'unsplash' ? cover.photo : null
  const fields = {
    title: values.title,
    destination: values.destination,
    start_date: values.startDate,
    end_date: values.endDate,
    currency: values.currency,
    budget_cents: values.budgetCents,
    cover_url: unsplash?.imageUrl ?? null,
    cover_credit_name: unsplash?.photographerName ?? null,
    cover_credit_url: unsplash?.photographerUrl ?? null,
  } satisfies TripInsert & TripUpdate

  try {
    const insert: TripInsert = { id: tripId, ...fields }
    const { error, status } = await client.from('trips').insert(insert)
    if (error && !isTripPkeyConflict(error)) {
      reportError(error, 'trips:create')
      const reason = failureReasonFromStatus(status)
      return error.message?.trim() === 'too_many_trips'
        ? { ok: false, reason, code: 'too_many_trips' }
        : { ok: false, reason }
    }
    if (error) {
      const retry = await client.from('trips').update(fields).eq('id', tripId).select('id')
      if (retry.error) {
        reportError(retry.error, 'trips:create-retry')
        return { ok: false, reason: failureReasonFromStatus(retry.status) }
      }
      if (retry.data.length === 0) return { ok: false, reason: 'server' }
    }
  } catch (error) {
    reportError(error, 'trips:create')
    return { ok: false, reason: 'network' }
  }

  const coverFailure = coverFile ? await uploadCover(client, tripId, coverFile) : null
  return coverFailure === null
    ? { ok: true, tripId, coverUploadFailed: false }
    : { ok: true, tripId, coverUploadFailed: true, coverFailure }
}

/** 23505 na chave primária de `trips`: o id já foi gravado (reenvio da mesma criação). */
function isTripPkeyConflict(error: { code?: string; message?: string }): boolean {
  return error.code === '23505' && (error.message ?? '').includes('trips_pkey')
}

/**
 * Envia a capa JÁ sanitizada e grava `cover_path`. A extensão vem do tipo do arquivo sanitizado
 * (pode ter virado JPEG). `null` = sucesso; senão, o motivo da falha.
 */
async function uploadCover(
  client: TripbookClient,
  tripId: string,
  cover: File,
): Promise<CoverFailureCode | null> {
  const extension = coverExtension(cover)
  if (!extension) return 'invalid_image'
  // O id em minúsculas (como `crypto.randomUUID()` gera e o banco devolve): a constraint exige `<id>/`.
  const path = `${tripId}/cover.${extension}`
  const bucket = client.storage.from(TRIP_COVERS_BUCKET)

  try {
    const upload = await bucket.upload(path, cover, { contentType: cover.type, upsert: false })
    if (upload.error) {
      reportError(upload.error, 'trips:cover-upload')
      return upload.error.message.includes('too_many_cover_uploads')
        ? 'too_many_cover_uploads'
        : 'failed'
    }
  } catch (error) {
    reportError(error, 'trips:cover-upload')
    return 'failed'
  }

  try {
    const update: TripUpdate = { cover_path: path }
    const { error } = await client.from('trips').update(update).eq('id', tripId)
    if (!error) return null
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
  return 'failed'
}
