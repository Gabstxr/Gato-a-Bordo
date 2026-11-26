import { describe, expect, it } from 'vitest'

import { imagesFromClipboard } from './clipboard-images'

const png = new File(['x'], 'a.png', { type: 'image/png' })
const jpg = new File(['x'], 'b.jpg', { type: 'image/jpeg' })
const txt = new File(['x'], 'c.txt', { type: 'text/plain' })

function item(kind: string, type: string, file: File | null) {
  return { kind, type, getAsFile: () => file }
}

function clipboard(files: File[], items: ReturnType<typeof item>[] = []): DataTransfer {
  return { files, items } as unknown as DataTransfer
}

describe('imagesFromClipboard', () => {
  it('sem dados, devolve lista vazia', () => {
    expect(imagesFromClipboard(null)).toEqual([])
  })

  it('devolve só as imagens de files, na ordem', () => {
    expect(imagesFromClipboard(clipboard([txt, png, jpg]))).toEqual([png, jpg])
  })

  it('files com imagem vence items', () => {
    const data = clipboard([png], [item('file', 'image/jpeg', jpg)])
    expect(imagesFromClipboard(data)).toEqual([png])
  })

  it('sem imagem em files, lê os items de arquivo com tipo de imagem', () => {
    const data = clipboard(
      [],
      [
        item('string', 'image/png', png),
        item('file', 'text/plain', txt),
        item('file', 'image/png', null),
        item('file', 'image/jpeg', jpg),
      ],
    )
    expect(imagesFromClipboard(data)).toEqual([jpg])
  })

  it('nada de imagem: lista vazia', () => {
    expect(imagesFromClipboard(clipboard([txt]))).toEqual([])
  })
})
