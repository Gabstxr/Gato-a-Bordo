import { describe, expect, it, vi } from 'vitest'

import { detectImageType, sanitizeImage, type ImageReencoder } from './sanitize-image'

const JPEG = [0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0, 0, 0, 0, 0]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]
const WEBP = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]

function makeFile(bytes: number[], type: string, name = 'foto.jpg'): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

function reencoderTo(type: string, size = 10): ImageReencoder {
  return vi.fn(async () => new Blob([new Uint8Array(size).fill(1)], { type }))
}

describe('detectImageType', () => {
  it('reconhece JPEG, PNG e WebP pelos primeiros bytes', () => {
    expect(detectImageType(new Uint8Array(JPEG))).toBe('image/jpeg')
    expect(detectImageType(new Uint8Array(PNG))).toBe('image/png')
    expect(detectImageType(new Uint8Array(WEBP))).toBe('image/webp')
  })

  it('recusa RIFF que não é WEBP, texto e vazio', () => {
    const wav = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]
    expect(detectImageType(new Uint8Array(wav))).toBeNull()
    expect(detectImageType(new TextEncoder().encode('<svg xmlns=...>'))).toBeNull()
    expect(detectImageType(new Uint8Array())).toBeNull()
  })
})

describe('sanitizeImage', () => {
  it('devolve o arquivo recodificado no mesmo tipo e nome', async () => {
    const reencode = reencoderTo('image/jpeg')
    const result = await sanitizeImage(makeFile(JPEG, 'image/jpeg'), { maxBytes: 100, reencode })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.file.type).toBe('image/jpeg')
    expect(result.file.name).toBe('foto.jpg')
    expect(result.file.size).toBe(10)
    expect(reencode).toHaveBeenCalledWith(expect.anything(), 'image/jpeg', {
      maxSide: 4000,
      quality: 0.9,
    })
  })

  it.each([
    ['image/png', PNG],
    ['image/webp', WEBP],
  ])('aceita %s', async (type, bytes) => {
    const result = await sanitizeImage(makeFile(bytes, type, 'x'), {
      maxBytes: 100,
      reencode: reencoderTo(type),
    })
    expect(result.ok).toBe(true)
  })

  it('recusa tipo declarado diferente do conteúdo, sem recodificar', async () => {
    const reencode = reencoderTo('image/png')
    const result = await sanitizeImage(makeFile(JPEG, 'image/png'), { maxBytes: 100, reencode })
    expect(result).toMatchObject({ ok: false, reason: 'type_mismatch' })
    expect(reencode).not.toHaveBeenCalled()
  })

  it('recusa conteúdo que não é imagem e tipos não aceitos', async () => {
    const reencode = reencoderTo('image/png')
    const text = makeFile([0x68, 0x69, 0x21, 0x21], 'image/png')
    expect(await sanitizeImage(text, { maxBytes: 100, reencode })).toMatchObject({
      reason: 'type_mismatch',
    })
    const gif = makeFile([0x47, 0x49, 0x46], 'image/gif')
    expect(await sanitizeImage(gif, { maxBytes: 100, reencode })).toMatchObject({
      reason: 'unsupported_type',
    })
  })

  it('falha (sem enviar o original) quando a recodificação lança ou devolve null', async () => {
    const throwing: ImageReencoder = () => Promise.reject(new Error('decode'))
    const nulling: ImageReencoder = () => Promise.resolve(null)
    for (const reencode of [throwing, nulling]) {
      const result = await sanitizeImage(makeFile(JPEG, 'image/jpeg'), { maxBytes: 100, reencode })
      expect(result).toMatchObject({ ok: false, reason: 'reencode_failed' })
    }
  })

  it('WebP pedido, PNG devolvido: recodifica em JPEG e devolve tipo e extensão reais', async () => {
    const reencode: ImageReencoder = vi.fn(async (_file, type) =>
      type === 'image/webp'
        ? new Blob([new Uint8Array(10)], { type: 'image/png' })
        : new Blob([new Uint8Array(7).fill(1)], { type }),
    )
    const result = await sanitizeImage(makeFile(WEBP, 'image/webp', 'praia.webp'), {
      maxBytes: 100,
      reencode,
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.file.type).toBe('image/jpeg')
    expect(result.file.name).toBe('praia.jpg')
    expect(result.file.size).toBe(7)
    expect(reencode).toHaveBeenNthCalledWith(1, expect.anything(), 'image/webp', expect.anything())
    expect(reencode).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      'image/jpeg',
      expect.objectContaining({ quality: 0.9 }),
    )
  })

  it('PNG sem encoder também cai para JPEG', async () => {
    const reencode: ImageReencoder = async (_file, type) =>
      type === 'image/png' ? null : new Blob([new Uint8Array(3).fill(1)], { type })
    const result = await sanitizeImage(makeFile(PNG, 'image/png', 'a.png'), {
      maxBytes: 100,
      reencode,
    })
    expect(result.ok && result.file.type).toBe('image/jpeg')
  })

  it('JPEG que falha continua sendo erro (sem segunda tentativa)', async () => {
    const reencode = vi.fn<ImageReencoder>(
      async () => new Blob([new Uint8Array(3)], { type: 'image/png' }),
    )
    const result = await sanitizeImage(makeFile(JPEG, 'image/jpeg'), { maxBytes: 100, reencode })
    expect(result).toMatchObject({ ok: false, reason: 'reencode_failed' })
    expect(reencode).toHaveBeenCalledTimes(1)
  })

  it('falha quando nem o JPEG de reserva sai (nunca devolve o original)', async () => {
    const result = await sanitizeImage(makeFile(WEBP, 'image/webp'), {
      maxBytes: 100,
      reencode: reencoderTo('image/png'),
    })
    expect(result).toMatchObject({ ok: false, reason: 'reencode_failed' })
  })

  it('aplica o limite de bytes ao JPEG de reserva', async () => {
    const reencode: ImageReencoder = async (_file, type) =>
      type === 'image/webp' ? null : new Blob([new Uint8Array(9)], { type })
    const result = await sanitizeImage(makeFile(WEBP, 'image/webp'), { maxBytes: 5, reencode })
    expect(result).toMatchObject({ ok: false, reason: 'too_large' })
  })

  it('aplica o limite de bytes depois da recodificação', async () => {
    const result = await sanitizeImage(makeFile(JPEG, 'image/jpeg'), {
      maxBytes: 5,
      reencode: reencoderTo('image/jpeg', 6),
    })
    expect(result).toMatchObject({ ok: false, reason: 'too_large' })
  })
})
