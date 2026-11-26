import { fetchMembers, findMemberRole } from '@/features/members/members-api'
import type { MemberRole } from '@/features/members/roles'
import { assertComplete } from '@/lib/incomplete-data'
import { reportError } from '@/lib/report-error'
import type { FailureReason } from '@/lib/request-failure'
import { sanitizeImage } from '@/lib/sanitize-image'
import type { TripbookClient } from '@/lib/supabase'
import { runWrite, type RawWriteResult } from '@/lib/supabase-write'

import {
  MAX_JOURNAL_ENTRIES_PER_TRIP,
  parseJournalError,
  type JournalErrorKey,
} from './journal-errors'
import { mapJournalRow, type JournalEntryView } from './journal-mapper'
import {
  buildJournalPhotoName,
  buildJournalPhotoPath,
  journalEntryFolder,
  JOURNAL_BUCKET,
  JOURNAL_PHOTO_MAX_BYTES,
  JOURNAL_PHOTO_URL_TTL,
  MAX_JOURNAL_PHOTOS,
} from './journal-photos'

/**
 * Última posição lida pela lista. Igual ao limite do banco (`too_many_journal_entries`, ver
 * `MAX_JOURNAL_ENTRIES_PER_TRIP`): a viagem nunca passa disso, então uma leitura cobre tudo e
 * nada é cortado em silêncio pelo limite padrão do PostgREST.
 */
const JOURNAL_LIST_LAST_INDEX = MAX_JOURNAL_ENTRIES_PER_TRIP - 1

export const JOURNAL_SELECT = 'id,trip_id,day,title,body,photo_paths,created_by,created_at'

// ---------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------

export interface JournalSnapshot {
  entries: JournalEntryView[]
  /** Nome exibido de cada membro atual, por `user_id`. Quem saiu da viagem não aparece. */
  authorNames: ReadonlyMap<string, string>
  /** Papel do usuário na viagem; `null` se não aparece como membro. */
  myRole: MemberRole | null
}

/**
 * Lê as entradas e os membros (nomes e papel do usuário) em paralelo. Lança em falha.
 * Ordem do servidor: dia decrescente; a ordem final de exibição é de `groupJournalByDay`.
 */
export async function fetchJournalSnapshot(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<JournalSnapshot> {
  const [entries, members] = await Promise.all([
    client
      .from('journal_entries')
      .select(JOURNAL_SELECT, { count: 'exact' })
      .eq('trip_id', tripId)
      .order('day', { ascending: false })
      .order('created_at')
      .order('id')
      .range(0, JOURNAL_LIST_LAST_INDEX),
    fetchMembers(client, tripId),
  ])
  if (entries.error) throw new Error('Falha ao buscar o diário', { cause: entries.error })
  assertComplete(entries, 'o diário')
  return {
    entries: entries.data.map(mapJournalRow),
    authorNames: new Map(members.map((member) => [member.userId, member.displayName])),
    myRole: findMemberRole(members, userId),
  }
}

/**
 * Uma entrada pela chave. `null` = não existe (ou a RLS a esconde). Lança em falha de leitura.
 * Um id que não é uuid (22P02) é tratado como inexistente.
 */
export async function fetchJournalEntry(
  client: TripbookClient,
  tripId: string,
  entryId: string,
): Promise<JournalEntryView | null> {
  const { data, error } = await client
    .from('journal_entries')
    .select(JOURNAL_SELECT)
    .eq('trip_id', tripId)
    .eq('id', entryId)
    .maybeSingle()
  if (error) {
    if (error.code === '22P02') return null
    throw new Error('Falha ao buscar a entrada do diário', { cause: error })
  }
  return data ? mapJournalRow(data) : null
}

/**
 * URLs assinadas (em lote) das fotos. `null` = esta foto não pôde ser assinada. Nunca lança:
 * sem URL, a interface mostra "Foto indisponível".
 */
export async function signJournalPhotoUrls(
  client: TripbookClient,
  paths: readonly string[],
): Promise<Map<string, string | null>> {
  const unique = [...new Set(paths)]
  const urls = new Map<string, string | null>(unique.map((path) => [path, null]))
  if (unique.length === 0) return urls
  try {
    const { data, error } = await client.storage
      .from(JOURNAL_BUCKET)
      .createSignedUrls(unique, JOURNAL_PHOTO_URL_TTL)
    if (error || !data) {
      reportError(error, 'journal:sign-photos')
      return urls
    }
    for (const item of data) {
      if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl)
    }
  } catch (error) {
    reportError(error, 'journal:sign-photos')
  }
  return urls
}

// ---------------------------------------------------------------------------------------------
// Escritas
// ---------------------------------------------------------------------------------------------

export type JournalFailure = { ok: false; reason: FailureReason; code: JournalErrorKey }
export type JournalWriteResult = { ok: true } | JournalFailure

/**
 * `entryCreated`: a entrada já existe no banco (só as fotos ou o ajuste final falharam). O
 * formulário reenvia com o mesmo id e o fluxo continua de onde parou.
 */
export type JournalCreateResult =
  { ok: true; id: string; failedPhotos: string[] } | (JournalFailure & { entryCreated: boolean })
export type JournalUpdateResult = { ok: true; failedPhotos: string[] } | JournalFailure

/** Campos de texto (o que o formulário envia). */
export interface JournalInput {
  /** `YYYY-MM-DD` */
  day: string
  title: string | null
  body: string
}

function runRows(
  context: string,
  write: () => PromiseLike<RawWriteResult<readonly unknown[]>>,
  expectedRows?: number,
): Promise<JournalWriteResult> {
  return runWrite(
    context,
    write,
    (rows): { ok: true } | null =>
      rows.length > 0 && (expectedRows === undefined || rows.length === expectedRows)
        ? { ok: true }
        : null,
    parseJournalError,
  )
}

/**
 * A escrita foi recusada de forma definitiva: o servidor respondeu com um erro reconhecido (ou
 * 0 linhas), então o UPDATE certamente não foi aplicado. Falha de rede, ou erro HTTP sem código
 * conhecido (ex.: 502/504 de gateway), não garante nada: o banco pode ter gravado.
 */
function isDefinitiveRefusal(failure: JournalFailure): boolean {
  return failure.reason === 'server' && failure.code !== 'unknown'
}

/** Remove arquivos do bucket. Falha na limpeza nunca vira erro para o usuário. */
async function removePhotos(
  client: TripbookClient,
  paths: readonly string[],
  context: string,
): Promise<void> {
  if (paths.length === 0) return
  try {
    const { error } = await client.storage.from(JOURNAL_BUCKET).remove([...paths])
    if (error) reportError(error, context)
  } catch (error) {
    reportError(error, context)
  }
}

interface UploadOutcome {
  /** Caminhos dos arquivos que subiram, na ordem escolhida. */
  paths: string[]
  /** Nomes (do arquivo original) das fotos que não subiram. */
  failed: string[]
}

/** Envia as fotos uma a uma, com `upsert: false`. Uma falha não interrompe as demais. */
async function uploadPhotos(
  client: TripbookClient,
  tripId: string,
  entryId: string,
  files: readonly File[],
  onProgress: ((done: number, total: number) => void) | undefined,
): Promise<UploadOutcome> {
  const outcome: UploadOutcome = { paths: [], failed: [] }
  const bucket = client.storage.from(JOURNAL_BUCKET)
  for (const [index, original] of files.entries()) {
    onProgress?.(index + 1, files.length)
    // Confere o tipo real e recodifica (sem EXIF/GPS). Se falhar, a original nunca é enviada.
    const sanitized = await sanitizeImage(original, { maxBytes: JOURNAL_PHOTO_MAX_BYTES })
    if (!sanitized.ok) {
      outcome.failed.push(original.name)
      continue
    }
    const file = sanitized.file
    const name = buildJournalPhotoName(file, crypto.randomUUID())
    if (name === null) {
      outcome.failed.push(file.name)
      continue
    }
    const path = buildJournalPhotoPath(tripId, entryId, name)
    try {
      const { error } = await bucket.upload(path, file, { contentType: file.type, upsert: false })
      if (error) {
        reportError(error, 'journal:photo-upload')
        outcome.failed.push(file.name)
      } else {
        outcome.paths.push(path)
      }
    } catch (error) {
      reportError(error, 'journal:photo-upload')
      outcome.failed.push(file.name)
    }
  }
  return outcome
}

export interface CreateJournalArgs {
  /** Gerado no cliente (`crypto.randomUUID()`) e reaproveitado em reenvios. */
  id: string
  input: JournalInput
  files: readonly File[]
  /** "Enviando foto `done` de `total`". */
  onProgress?: (done: number, total: number) => void
}

/**
 * Cria a entrada sem fotos, envia os arquivos e grava `photo_paths`.
 * - 23505 na chave primária = reenvio da mesma criação: segue o fluxo (e regrava os textos).
 * - Se algumas fotos falham, a entrada é salva com as que subiram (`failedPhotos`).
 * - Se o update final é recusado de forma definitiva, os arquivos enviados são removidos. Se o
 *   resultado é incerto (rede), ficam: a entrada pode já apontar para eles, e os que sobrarem
 *   somem quando a pasta da entrada for apagada.
 */
export async function createJournalEntry(
  client: TripbookClient,
  tripId: string,
  { id, input, files, onProgress }: CreateJournalArgs,
): Promise<JournalCreateResult> {
  if (files.length > MAX_JOURNAL_PHOTOS) {
    return { ok: false, reason: 'server', code: 'invalid_data', entryCreated: false }
  }

  const insert = await runRows('journal:create', () =>
    client
      .from('journal_entries')
      .insert({ id, trip_id: tripId, day: input.day, title: input.title, body: input.body })
      .select('id'),
  )
  const alreadyExisted = !insert.ok && insert.code === 'already_created'
  if (!insert.ok && !alreadyExisted) return { ...insert, entryCreated: false }

  const { paths, failed } = await uploadPhotos(client, tripId, id, files, onProgress)
  if (paths.length === 0 && !alreadyExisted) return { ok: true, id, failedPhotos: failed }

  const patch = {
    ...(alreadyExisted ? { day: input.day, title: input.title, body: input.body } : {}),
    ...(paths.length > 0 ? { photo_paths: paths } : {}),
  }
  const update = await runRows('journal:create-photos', () =>
    client.from('journal_entries').update(patch).eq('trip_id', tripId).eq('id', id).select('id'),
  )
  if (!update.ok) {
    if (isDefinitiveRefusal(update)) await removePhotos(client, paths, 'journal:create-cleanup')
    return { ...update, entryCreated: true }
  }
  return { ok: true, id, failedPhotos: failed }
}

export interface UpdateJournalArgs {
  input: JournalInput
  /** Fotos novas a enviar. */
  files: readonly File[]
  /** Caminhos de fotos atuais a remover. */
  removedPaths: readonly string[]
  onProgress?: (done: number, total: number) => void
}

/**
 * Edita a entrada (só o autor).
 * - Adicionar: envia as fotos novas e grava as atuais + as novas; se o update é recusado de forma
 *   definitiva, remove as novas (em falha incerta, como rede, mantém: o update pode ter sido aplicado).
 * - Remover: grava primeiro o update sem as removidas e só depois apaga os arquivos.
 */
export async function updateJournalEntry(
  client: TripbookClient,
  tripId: string,
  entry: Pick<JournalEntryView, 'id' | 'photoPaths'>,
  { input, files, removedPaths, onProgress }: UpdateJournalArgs,
): Promise<JournalUpdateResult> {
  const removed = new Set(removedPaths)
  const kept = entry.photoPaths.filter((path) => !removed.has(path))
  if (kept.length + files.length > MAX_JOURNAL_PHOTOS) {
    return { ok: false, reason: 'server', code: 'invalid_data' }
  }

  const { paths: added, failed } = await uploadPhotos(client, tripId, entry.id, files, onProgress)
  const update = await runRows('journal:update', () =>
    client
      .from('journal_entries')
      .update({
        day: input.day,
        title: input.title,
        body: input.body,
        photo_paths: [...kept, ...added],
      })
      .eq('trip_id', tripId)
      .eq('id', entry.id)
      .select('id'),
  )
  if (!update.ok) {
    if (isDefinitiveRefusal(update)) await removePhotos(client, added, 'journal:update-cleanup')
    return update
  }
  // Só depois de a entrada deixar de apontar para elas.
  await removePhotos(
    client,
    entry.photoPaths.filter((path) => removed.has(path)),
    'journal:update-cleanup',
  )
  return { ok: true, failedPhotos: failed }
}

/**
 * Apaga a entrada: lista a pasta, apaga a linha (confere que foi 1) e remove os arquivos. Falha
 * ao listar cai nas fotos conhecidas da entrada; falha ao remover só vai para `reportError`: a entrada já foi apagada.
 */
export async function deleteJournalEntry(
  client: TripbookClient,
  tripId: string,
  entry: Pick<JournalEntryView, 'id' | 'photoPaths'>,
): Promise<JournalWriteResult> {
  const entryId = entry.id
  const folder = journalEntryFolder(tripId, entryId)
  // Se a listagem falha, ao menos as fotos que a entrada referencia são removidas.
  let files: string[] = [...entry.photoPaths]
  try {
    const { data, error } = await client.storage.from(JOURNAL_BUCKET).list(folder, { limit: 100 })
    if (error) reportError(error, 'journal:delete-list')
    else files = data.map((object) => `${folder}/${object.name}`)
  } catch (error) {
    reportError(error, 'journal:delete-list')
  }

  const result = await runRows(
    'journal:delete',
    () =>
      client.from('journal_entries').delete().eq('trip_id', tripId).eq('id', entryId).select('id'),
    1,
  )
  if (!result.ok) return result
  await removePhotos(client, files, 'journal:delete-cleanup')
  return { ok: true }
}
