import { coverExtension } from '@/features/trips/trip-form-schema'

export const JOURNAL_BUCKET = 'trip-journal'
/** Fotos por entrada (igual ao check do banco). */
export const MAX_JOURNAL_PHOTOS = 6
export const JOURNAL_PHOTO_MAX_BYTES = 8 * 1024 * 1024
/** Validade das URLs assinadas (segundos). */
export const JOURNAL_PHOTO_URL_TTL = 60 * 60

/**
 * Extensão do arquivo em minúsculas (`jpg`, `png`, `webp`; jpeg vira jpg) ou `null` se o tipo não
 * for aceito. Os tipos são os mesmos da capa e do bucket `trip-journal`.
 */
export function journalPhotoExtension(file: Pick<File, 'type'>): string | null {
  return coverExtension(file)
}

/** Mensagem de erro da foto, ou `null` quando o arquivo é aceito (tipo e tamanho). */
export function validateJournalPhoto(file: Pick<File, 'type' | 'size'>): string | null {
  if (journalPhotoExtension(file) === null) return 'Escolha uma imagem JPEG, PNG ou WebP.'
  if (file.size > JOURNAL_PHOTO_MAX_BYTES) return 'A foto precisa ter no máximo 8 MB.'
  return null
}

/** `<uuid>.<ext>` ou `null` se o tipo não for aceito. `uuid` vem de `crypto.randomUUID()`. */
export function buildJournalPhotoName(file: Pick<File, 'type'>, uuid: string): string | null {
  const extension = journalPhotoExtension(file)
  return extension === null ? null : `${uuid.toLowerCase()}.${extension}`
}

/** Pasta da entrada no bucket: `<trip_id>/<entry_id>`. */
export function journalEntryFolder(tripId: string, entryId: string): string {
  return `${tripId}/${entryId}`
}

/** Caminho completo: `<trip_id>/<entry_id>/<nome>`. */
export function buildJournalPhotoPath(tripId: string, entryId: string, name: string): string {
  return `${journalEntryFolder(tripId, entryId)}/${name}`
}
