/**
 * Sanitização de imagens antes do upload: confere os "magic bytes" (o tipo declarado pelo
 * navegador vem do nome do arquivo e pode mentir) e recodifica a imagem, o que descarta EXIF
 * (GPS, modelo da câmera, data) e qualquer dado anexado ao arquivo. Falha na recodificação
 * nunca devolve o original.
 */

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp'

export type SanitizeFailureReason =
  'unsupported_type' | 'type_mismatch' | 'reencode_failed' | 'too_large'

export type SanitizeResult =
  { ok: true; file: File } | { ok: false; reason: SanitizeFailureReason; message: string }

export interface ReencodeOptions {
  /** Maior lado, em pixels; imagens maiores são reduzidas mantendo a proporção. */
  maxSide: number
  /** 0 a 1; só vale para JPEG e WebP. */
  quality: number
}

/** Recodifica a imagem no tipo pedido (ou `null` se não conseguir). Injetável nos testes. */
export type ImageReencoder = (
  file: Blob,
  type: ImageMime,
  options: ReencodeOptions,
) => Promise<Blob | null>

export const MAX_IMAGE_SIDE = 4000
export const JPEG_QUALITY = 0.9

const MESSAGES: Record<SanitizeFailureReason, string> = {
  unsupported_type: 'Escolha uma imagem JPEG, PNG ou WebP.',
  type_mismatch: 'O conteúdo do arquivo não corresponde ao tipo da imagem. Escolha outra imagem.',
  reencode_failed: 'Não foi possível preparar a imagem. Tente outra imagem.',
  too_large: 'A imagem ficou grande demais depois de preparada. Escolha uma menor.',
}

export function isImageMime(value: string): value is ImageMime {
  return value === 'image/jpeg' || value === 'image/png' || value === 'image/webp'
}

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, index) => bytes[offset + index] === byte)
}

/** Tipo real pelos primeiros bytes (JPEG FFD8FF, PNG 89504E47…, WEBP "RIFF....WEBP"). */
export function detectImageType(bytes: Uint8Array): ImageMime | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'image/webp'
  }
  return null
}

async function readHead(blob: Blob, length: number): Promise<Uint8Array> {
  const head = blob.slice(0, length)
  if (typeof head.arrayBuffer === 'function') return new Uint8Array(await head.arrayBuffer())
  return new Uint8Array(await new Response(head).arrayBuffer())
}

/** Recodificação real (navegador): bitmap com a orientação aplicada, canvas, `toBlob`. */
export const canvasReencode: ImageReencoder = async (file, type, { maxSide, quality }) => {
  if (typeof createImageBitmap !== 'function') return null
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const encoderQuality = type === 'image/png' ? undefined : quality

    if (typeof OffscreenCanvas === 'function') {
      const canvas = new OffscreenCanvas(width, height)
      const context = canvas.getContext('2d')
      if (!context) return null
      if (type === 'image/jpeg') {
        // JPEG não tem transparência: sem fundo, as áreas transparentes ficariam pretas.
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, width, height)
      }
      context.drawImage(bitmap, 0, 0, width, height)
      return await canvas.convertToBlob({ type, quality: encoderQuality })
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null
    if (type === 'image/jpeg') {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)
    }
    context.drawImage(bitmap, 0, 0, width, height)
    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, type, encoderQuality)
    })
  } finally {
    bitmap.close()
  }
}

function fail(reason: SanitizeFailureReason): SanitizeResult {
  return { ok: false, reason, message: MESSAGES[reason] }
}

export interface SanitizeOptions {
  /** Limite de bytes DEPOIS da recodificação (5 MB capa, 8 MB diário). */
  maxBytes: number
  reencode?: ImageReencoder
}

/**
 * Valida os magic bytes contra o tipo declarado e devolve um novo `File` recodificado, sem
 * metadados, no mesmo tipo. Se o navegador não codifica o tipo (PNG/WebP), recodifica em JPEG e
 * devolve o tipo e a extensão reais: use sempre `file.type` do resultado. Nunca lança.
 */
export async function sanitizeImage(
  file: File,
  { maxBytes, reencode = canvasReencode }: SanitizeOptions,
): Promise<SanitizeResult> {
  if (!isImageMime(file.type)) return fail('unsupported_type')
  let detected: ImageMime | null
  try {
    detected = detectImageType(await readHead(file, 12))
  } catch {
    return fail('reencode_failed')
  }
  if (detected === null || detected !== file.type) return fail('type_mismatch')

  const options = { maxSide: MAX_IMAGE_SIDE, quality: JPEG_QUALITY }
  const attempt = async (type: ImageMime): Promise<Blob | null> => {
    try {
      const blob = await reencode(file, type, options)
      // Tipo diferente do pedido = o navegador caiu para outro formato (ex.: PNG ao pedir WebP).
      return blob !== null && blob.type === type && blob.size > 0 ? blob : null
    } catch {
      return null
    }
  }

  let outputType: ImageMime = detected
  let output = await attempt(detected)
  if (output === null && detected !== 'image/jpeg') {
    // Sem encoder para o tipo (ex.: WebP no Safari): recodifica em JPEG e devolve o tipo real.
    // Nunca se envia o original, que ainda teria os metadados.
    outputType = 'image/jpeg'
    output = await attempt(outputType)
  }
  if (output === null) return fail('reencode_failed')
  if (output.size > maxBytes) return fail('too_large')
  const name = outputType === detected ? file.name : replaceExtension(file.name, 'jpg')
  return { ok: true, file: new File([output], name, { type: outputType }) }
}

function replaceExtension(name: string, extension: string): string {
  const dot = name.lastIndexOf('.')
  return `${dot > 0 ? name.slice(0, dot) : name}.${extension}`
}
