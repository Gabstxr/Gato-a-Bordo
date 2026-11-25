import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from './confirm-dialog'

function Harness({
  onConfirm = () => {},
  pending = false,
}: {
  onConfirm?: () => void
  pending?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true)
        }}
      >
        Abrir
      </button>
      {open ? (
        <ConfirmDialog
          title="Remover da viagem?"
          description={<p>Esta ação não pode ser desfeita.</p>}
          confirmLabel="Remover"
          pending={pending}
          onConfirm={onConfirm}
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}

describe('ConfirmDialog', () => {
  it('abre como dialog rotulado e descrito, com foco em Cancelar', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    const dialog = screen.getByRole('dialog', { name: 'Remover da viagem?' })
    expect(dialog).toHaveAccessibleDescription('Esta ação não pode ser desfeita.')
    expect(dialog).toHaveAttribute('open')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
  })

  it('Esc (evento cancel do <dialog>) fecha e devolve o foco a quem abriu', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Abrir' })
    await user.click(opener)

    // jsdom não traduz a tecla Esc em `cancel`; disparamos o evento que o navegador emite.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('Cancelar fecha sem confirmar', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('confirmar chama onConfirm', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await user.click(screen.getByRole('button', { name: 'Remover' }))

    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('durante o envio, ignora cliques e Esc e mantém o foco dentro do diálogo', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn()
    render(<Harness pending onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Abrir' }))

    const cancel = screen.getByRole('button', { name: 'Cancelar' })
    const confirm = screen.getByRole('button', { name: 'Aguarde…' })
    expect(cancel).toHaveAttribute('aria-disabled', 'true')
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    // Não usa o atributo disabled: o botão focado continua focado.
    expect(cancel).not.toBeDisabled()
    expect(cancel).toHaveFocus()

    await user.click(confirm)
    await user.click(cancel)
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))

    expect(onConfirm).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true)
  })

  it('se o foco sair do diálogo durante o envio, volta para ele', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Pending pending={false} />)
    await user.click(screen.getByRole('button', { name: 'Fora' }))
    expect(screen.getByRole('button', { name: 'Fora' })).toHaveFocus()

    rerender(<Pending pending />)
    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('quem abriu saiu da página: o foco vai para returnFocusTo', async () => {
    const user = userEvent.setup()
    render(<GoneOpener />)
    await user.click(screen.getByRole('button', { name: 'Remover linha' }))
    // A linha (e o botão que abriu o diálogo) some, depois o diálogo fecha.
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lista' })).toHaveFocus()
  })
})

/** Diálogo aberto desde o início, com um botão fora dele para tirar o foco. */
function Pending({ pending }: { pending: boolean }) {
  return (
    <>
      <button type="button">Fora</button>
      <ConfirmDialog
        title="T"
        description={<p>D</p>}
        confirmLabel="Ok"
        pending={pending}
        onConfirm={() => {}}
        onClose={() => {}}
      />
    </>
  )
}

function GoneOpener() {
  const [rows, setRows] = useState(['a'])
  const [open, setOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  return (
    <>
      <h2 ref={heading} tabIndex={-1}>
        Lista
      </h2>
      {rows.map((row) => (
        <button
          key={row}
          type="button"
          onClick={() => {
            setOpen(true)
          }}
        >
          Remover linha
        </button>
      ))}
      {open ? (
        <ConfirmDialog
          title="Remover?"
          description={<p>Certeza?</p>}
          confirmLabel="Confirmar"
          returnFocusTo={() => heading.current}
          onConfirm={() => {
            setRows([])
            setOpen(false)
          }}
          onClose={() => {
            setOpen(false)
          }}
        />
      ) : null}
    </>
  )
}
