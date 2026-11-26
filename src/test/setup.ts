import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

afterEach(() => {
  cleanup()
})

// jsdom não implementa showModal/close de <dialog>: simulamos o essencial (atributo open).
if (
  typeof HTMLDialogElement !== 'undefined' &&
  typeof HTMLDialogElement.prototype.showModal !== 'function'
) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open')
  }
}

// jsdom não tem canvas nem createImageBitmap: simulamos o mínimo para `canvasReencode`
// (src/lib/sanitize-image.ts) devolver um blob do tipo pedido.
if (typeof createImageBitmap !== 'function') {
  vi.stubGlobal('createImageBitmap', () =>
    Promise.resolve({ width: 100, height: 50, close: () => undefined }),
  )
}
if (typeof OffscreenCanvas !== 'function') {
  class FakeOffscreenCanvas {
    width: number
    height: number
    constructor(width: number, height: number) {
      this.width = width
      this.height = height
    }
    getContext() {
      return { drawImage: () => undefined, fillRect: () => undefined, fillStyle: '' }
    }
    convertToBlob({ type }: { type: string }) {
      return Promise.resolve(new Blob(['recodificada'], { type }))
    }
  }
  vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas)
}
