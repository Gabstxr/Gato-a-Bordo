import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Modal } from './modal'

describe('Modal', () => {
  it('rotulado pelo título, com o subtítulo e o conteúdo', () => {
    render(
      <Modal title="Casal AB" subtitle="Casal" onClose={() => {}}>
        <p>conteúdo</p>
      </Modal>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Casal AB' })
    expect(dialog).toHaveTextContent('Casal')
    expect(dialog).toHaveTextContent('conteúdo')
  })

  it('clique no fundo fecha; clique dentro não', () => {
    const onClose = vi.fn()
    render(
      <Modal title="Grupo" onClose={onClose}>
        <p>dentro</p>
      </Modal>,
    )
    const inside = screen.getByText('dentro')
    const dialog = screen.getByRole('dialog')
    fireEvent.pointerDown(inside)
    fireEvent.click(inside)
    expect(onClose).not.toHaveBeenCalled()
    // Arrastar de dentro e soltar no fundo (ex.: selecionar texto) não fecha.
    fireEvent.pointerDown(inside)
    fireEvent.click(dialog)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('ao desmontar sem quem abriu, o foco vai para returnFocusTo', () => {
    const target = document.createElement('button')
    document.body.append(target)
    const { unmount } = render(
      <Modal title="Grupo" returnFocusTo={() => target} onClose={() => {}}>
        <p>x</p>
      </Modal>,
    )
    unmount()
    expect(target).toHaveFocus()
    target.remove()
  })
})
