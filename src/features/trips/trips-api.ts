import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'

import { assertComplete } from '@/lib/incomplete-data'
import { reportError } from '@/lib/report-error'
import { sanitizeImage, type SanitizeFailureReason } from '@/lib/sanitize-image'
import { failureReasonFromStatus, type FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { mapTripRow, mapTripRows, type TripRow } from './trip-mapper'
import type { TripFormValues } from './trip-form-schema'
import { COVER_MAX_BYTES, coverExtension } from './cover-file'
import type { CoverChoice, Trip, TripCover } from './types'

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

/**
 * Mensagem do campo da capa quando a imagem é recusada na preparação (antes de gravar nada).
 * `outcome`: o que não aconteceu, dito pela tela (ex.: "A viagem não foi criada.").
 */
export function coverRejectedMessage(reason: SanitizeFailureReason, outcome: string): string {
  const message = COVER_REJECTED_MESSAGES[reason]
  return reason === 'unsupported_type' ? message : `${message} ${outcome}`
}

const COVER_REJECTED_MESSAGES: Record<SanitizeFailureReason, string> = {
  unsupported_type: 'Escolha uma imagem JPEG, PNG ou WebP.',
  type_mismatch: 'Este arquivo não é a imagem que parece. Escolha outra.',
  reencode_failed: 'Não deu para usar a imagem. Tente outra ou tire a capa.',
  too_large: 'A imagem passou de 5 MB. Escolha uma menor.',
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

export type DeleteTripResult =
  { ok: true } | { ok: false; reason: 'not_owner' | 'network' | 'server' }

/**
 * Exclui a viagem pela Edge Function `delete-trip`: ela apaga com o token do usuário (a RLS
 * exige owner) e depois limpa as pastas da viagem no Storage. `trip_not_found` = não é owner ou
 * a viagem já não existe. Outro 404 (ex.: função não publicada no gateway) conta como `server`.
 */
export async function deleteTrip(
  client: TripbookClient,
  tripId: string,
): Promise<DeleteTripResult> {
  try {
    const { error } = await client.functions.invoke('delete-trip', { body: { trip_id: tripId } })
    if (!error) return { ok: true }
    const context: unknown = error instanceof FunctionsHttpError ? error.context : null
    const status = context instanceof Response ? context.status : null
    if (status === 404 && context instanceof Response && (await isTripNotFound(context))) {
      return { ok: false, reason: 'not_owner' }
    }
    reportError(error, 'trips:delete')
    return { ok: false, reason: error instanceof FunctionsFetchError ? 'network' : 'server' }
  } catch (error) {
    reportError(error, 'trips:delete')
    return { ok: false, reason: 'network' }
  }
}

async function isTripNotFound(response: Response): Promise<boolean> {
  try {
    const body: unknown = await response.clone().json()
    return (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      body.error === 'trip_not_found'
    )
  } catch {
    return false
  }
}

/** Papel do usuário na viagem, ou `null` se não é membro. */
export async function fetchMyTripRole(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<Database['public']['Enums']['trip_role'] | null> {
  const { data, error } = await client
    .from('trip_members')
    .select('role')
    .eq('trip_id', tripId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error('Falha ao buscar seu papel na viagem', { cause: error })
  return data?.role ?? null
}

/** O que fazer com a capa ao salvar a edição. */
export type CoverChange =
  { kind: 'keep' } | { kind: 'remove' } | { kind: 'replace'; choice: CoverChoice }

export type UpdateTripCode = 'currency_locked' | 'not_editor'

export const UPDATE_TRIP_MESSAGES: Record<UpdateTripCode, string> = {
  currency_locked: 'A moeda não muda depois que a viagem tem despesas ou pagamentos.',
  not_editor: 'Você não pode mais editar esta viagem. Só o dono ou um editor muda os dados.',
}

export type UpdateTripResult =
  | { ok: true; coverUploadFailed: boolean; coverFailure?: CoverFailureCode }
  | { ok: false; reason: FailureReason; code?: UpdateTripCode }
  | { ok: false; reason: 'cover_rejected'; cover: SanitizeFailureReason }

/**
 * Salva a edição da viagem (owner/editor; a RLS e o GRANT de coluna conferem).
 * - Trocar a moeda com despesa ou acerto é recusado pelo banco (`currency_locked`).
 * - Capa nova de arquivo: sanitizada antes (recusada = nada muda), enviada para um nome novo na
 *   pasta da viagem e só então ligada; a anterior é apagada do Storage depois.
 * - Capa do Unsplash ou "remover": grava junto dos campos e apaga o arquivo anterior, se havia.
 * Falha ao enviar a capa não desfaz os campos já salvos (`coverUploadFailed`).
 */
export async function updateTrip(
  client: TripbookClient,
  trip: Pick<Trip, 'id' | 'cover'>,
  values: TripFormValues,
  coverChange: CoverChange,
): Promise<UpdateTripResult> {
  let coverFile: File | null = null
  if (coverChange.kind === 'replace' && coverChange.choice.kind === 'file') {
    const sanitized = await sanitizeImage(coverChange.choice.file, { maxBytes: COVER_MAX_BYTES })
    if (!sanitized.ok) return { ok: false, reason: 'cover_rejected', cover: sanitized.reason }
    coverFile = sanitized.file
  }

  const fields: TripUpdate = {
    title: values.title,
    destination: values.destination,
    start_date: values.startDate,
    end_date: values.endDate,
    currency: values.currency,
    budget_cents: values.budgetCents,
  }
  const unsplash =
    coverChange.kind === 'replace' && coverChange.choice.kind === 'unsplash'
      ? coverChange.choice.photo
      : null
  if (unsplash) {
    Object.assign(fields, {
      cover_path: null,
      cover_url: unsplash.imageUrl,
      cover_credit_name: unsplash.photographerName,
      cover_credit_url: unsplash.photographerUrl,
    } satisfies TripUpdate)
  } else if (coverChange.kind === 'remove') {
    Object.assign(fields, {
      cover_path: null,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    } satisfies TripUpdate)
  }

  try {
    const { data, error, status } = await client
      .from('trips')
      .update(fields)
      .eq('id', trip.id)
      .select('id')
    if (error) {
      reportError(error, 'trips:update')
      const reason = failureReasonFromStatus(status)
      return error.message?.trim() === 'currency_locked'
        ? { ok: false, reason, code: 'currency_locked' }
        : { ok: false, reason }
    }
    // Sem linha de volta: a RLS escondeu (não é mais owner/editor ou saiu da viagem).
    if (data.length === 0) return { ok: false, reason: 'server', code: 'not_editor' }
  } catch (error) {
    reportError(error, 'trips:update')
    return { ok: false, reason: 'network' }
  }

  const oldPath = storagePath(trip.cover)
  if (coverFile) {
    const failure = await uploadCover(client, trip.id, coverFile, `cover-${String(Date.now())}`)
    if (failure !== null) return { ok: true, coverUploadFailed: true, coverFailure: failure }
    if (oldPath) await removeCoverObject(client, oldPath)
  } else if (oldPath && (unsplash || coverChange.kind === 'remove')) {
    await removeCoverObject(client, oldPath)
  }
  return { ok: true, coverUploadFailed: false }
}

function storagePath(cover: TripCover | undefined): string | null {
  return cover?.kind === 'storage' ? cover.path : null
}

/** Apaga um arquivo de capa que deixou de ser usado. Falha só é registrada (objeto órfão). */
async function removeCoverObject(client: TripbookClient, path: string): Promise<void> {
  try {
    const { error } = await client.storage.from(TRIP_COVERS_BUCKET).remove([path])
    if (error) reportError(error, 'trips:cover-remove-old')
  } catch (error) {
    reportError(error, 'trips:cover-remove-old')
  }
}

/**
 * O limite de 20 capas é levantado dentro da política do bucket. O Storage API não repassa o texto:
 * o cliente recebe "database error, code: P0001" (conferido no Supabase local em 29/11/2026,
 * `supabase/local-tests/storage-limits.test.ts`). Na política da capa, P0001 só sai desse limite;
 * as outras recusas são de RLS.
 */
function isTooManyCoverUploads(message: string): boolean {
  return message.includes('too_many_cover_uploads') || /\bcode: P0001\b/.test(message)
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
  name = 'cover',
): Promise<CoverFailureCode | null> {
  const extension = coverExtension(cover)
  if (!extension) return 'invalid_image'
  // O id em minúsculas (como `crypto.randomUUID()` gera e o banco devolve): a constraint exige `<id>/`.
  const path = `${tripId}/${name}.${extension}`
  const bucket = client.storage.from(TRIP_COVERS_BUCKET)

  try {
    const upload = await bucket.upload(path, cover, { contentType: cover.type, upsert: false })
    if (upload.error) {
      reportError(upload.error, 'trips:cover-upload')
      return isTooManyCoverUploads(upload.error.message) ? 'too_many_cover_uploads' : 'failed'
    }
  } catch (error) {
    reportError(error, 'trips:cover-upload')
    return 'failed'
  }

  try {
    // Exclusiva com a foto do Unsplash (CHECK no banco): limpa as colunas dela junto.
    const update: TripUpdate = {
      cover_path: path,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    }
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
