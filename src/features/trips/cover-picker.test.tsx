import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { CoverPicker } from './cover-picker'

function Harness() {
  const [file, setFile] = useState<File | null>(null)
  return <CoverPicker value={file} onChange={setFile} />
}

beforeEach(() => {
  // jsdom não implementa URLs de objeto.
  URL.createObjectURL = vi.fn(() => 'blob:teste')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'praia.webp', { type: 'image/webp' })
const gif = () => new File(['x'], 'anim.gif', { type: 'image/gif' })

describe('CoverPicker', () => {
  it('o input tem um único rótulo acessível', () => {
    render(<Harness />)
    const input = screen.getByLabelText(/Foto de capa/)
    expect(input).toHaveAccessibleName('Foto de capa (opcional) Escolher uma foto')
    expect(input).toBeInstanceOf(HTMLInputElement)
    expect(input instanceof HTMLInputElement ? input.labels?.length : 0).toBe(1)
  })

  it('mostra a prévia e, ao remover, devolve o foco à escolha de foto', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText(/Foto de capa/)

    await user.upload(input, photo())
    expect(screen.getByRole('img', { name: /Pré-visualização/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remover' }))
    expect(screen.queryByRole('img', { name: /Pré-visualização/ })).not.toBeInTheDocument()
    expect(input).toHaveFocus()
  })

  it('arquivo inválido com uma foto já escolhida: avisa que a anterior foi mantida', async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)
    const input = screen.getByLabelText(/Foto de capa/)

    await user.upload(input, photo())
    await user.upload(input, gif())

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escolha uma imagem JPEG, PNG ou WebP. A foto escolhida antes foi mantida.',
    )
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('praia.webp')).toBeInTheDocument()
  })

  it('arquivo inválido sem foto anterior: só o motivo', async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)

    await user.upload(screen.getByLabelText(/Foto de capa/), gif())
    expect(screen.getByRole('alert')).toHaveTextContent(/^Escolha uma imagem JPEG, PNG ou WebP\.$/)
  })
})
