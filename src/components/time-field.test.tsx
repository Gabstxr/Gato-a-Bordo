import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { TimeField } from './time-field'

function Harness({
  initial = '',
  onBlur,
  listAfter,
}: {
  initial?: string
  onBlur?: () => void
  listAfter?: string
}) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <label htmlFor="hora">Início</label>
      <TimeField
        id="hora"
        value={value}
        onChange={setValue}
        onBlur={onBlur}
        listAfter={listAfter}
        optionHint={listAfter ? () => 'dica' : undefined}
      />
      <button type="button">Outro</button>
    </>
  )
}

describe('TimeField', () => {
  it('é um combobox digitável com o relógio no fim; a lista começa fechada', () => {
    render(<Harness />)
    const input = screen.getByRole('combobox', { name: 'Início' })
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('digitar "930" e sair do campo grava 09:30', async () => {
    const user = userEvent.setup()
    const onBlur = vi.fn()
    render(<Harness onBlur={onBlur} />)
    const input = screen.getByRole('combobox', { name: 'Início' })
    await user.type(input, '930')
    await user.click(screen.getByRole('button', { name: 'Outro' }))
    expect(input).toHaveValue('09:30')
    expect(onBlur).toHaveBeenCalled()
  })

  it('texto que não é horário fica como está (a validação aponta)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByRole('combobox', { name: 'Início' })
    await user.type(input, '99')
    await user.tab()
    expect(input).toHaveValue('99')
  })

  it('clicar abre a lista de 15 em 15 min, destacando 09:00; clicar numa opção escolhe', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByRole('combobox', { name: 'Início' })
    await user.click(input)
    const list = screen.getByRole('listbox', { name: 'Horários' })
    expect(within(list).getAllByRole('option')).toHaveLength(96)
    expect(within(list).getByRole('option', { selected: true })).toHaveTextContent('09:00')
    expect(input).toHaveAttribute('aria-expanded', 'true')

    await user.click(within(list).getByRole('option', { name: '14:30' }))
    expect(input).toHaveValue('14:30')
    expect(input).toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('teclado: seta abre e move, Enter escolhe sem enviar, Esc fecha', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit()
        }}
      >
        <Harness initial="10:00" />
      </form>,
    )
    const input = screen.getByRole('combobox', { name: 'Início' })
    input.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('10:00')
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(input).toHaveValue('10:30')
    expect(onSubmit).not.toHaveBeenCalled()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('digitar destaca o horário mais próximo da lista', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.type(screen.getByRole('combobox', { name: 'Início' }), '14:10')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('14:15')
  })

  it('com listAfter, a lista começa depois dele, com dica, e destaca uma hora depois', async () => {
    const user = userEvent.setup()
    render(<Harness listAfter="09:00" />)
    await user.click(screen.getByRole('combobox', { name: 'Início' }))
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('09:15dica')
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('10:00')
  })
  it('clique fora fecha a lista', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('combobox', { name: 'Início' }))
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    await user.pointer({ keys: '[MouseLeft]', target: document.body })
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
