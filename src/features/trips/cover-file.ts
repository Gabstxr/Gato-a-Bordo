// Regras do arquivo de capa, sem zod: `trips-api` (JS principal) importa daqui.

export const COVER_MAX_BYTES = 5 * 1024 * 1024

/** Tipos aceitos pelo bucket `trip-covers`, com a extensão usada no caminho. */
export const COVER_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const

type CoverMimeType = keyof typeof COVER_EXTENSIONS

function isCoverMimeType(type: string): type is CoverMimeType {
  return Object.hasOwn(COVER_EXTENSIONS, type)
}

/** Extensão do arquivo de capa (`jpg`, `png`, `webp`) ou `null` se o tipo não for aceito. */
export function coverExtension(file: Pick<File, 'type'>): string | null {
  return isCoverMimeType(file.type) ? COVER_EXTENSIONS[file.type] : null
}

/** Mensagem de erro da capa, ou `null` quando o arquivo é aceito. */
export function validateCoverFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!isCoverMimeType(file.type)) return 'Escolha uma imagem JPEG, PNG ou WebP.'
  if (file.size > COVER_MAX_BYTES) return 'A imagem precisa ter no máximo 5 MB.'
  return null
}
