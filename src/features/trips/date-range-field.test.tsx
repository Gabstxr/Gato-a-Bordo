import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DateRangeField } from './date-range-field'

function Harness({ initial = ['', ''] }: { initial?: [string, string] }) {
  const [range, setRange] = useState<[string, string]>(initial)
  return (
    <>
      <label htmlFor="datas" id="datas-rotulo">
        Datas
      </label>
      <DateRangeField
        id="datas"
        start={range[0]}
        end={range[1]}
        onChange={(start, end) => {
          setRange([start, end])
        }}
      />
      <p data-testid="valor">{`${range[0]}|${range[1]}`}</p>
    </>
  )
}

/** Nome acessível do botão do dia (evita casar "13" ao buscar "3"). */
function maio(day: number) {
  return new RegExp(`(^| )${String(day)} de maio de 2027`)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 4, 1) })
})
afterEach(() => {
  vi.useRealTimers()
})

const day = (text: RegExp) => screen.getByRole('button', { name: text })

describe('DateRangeField', () => {
  it('sem datas: mostra o convite a escolher', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: /Datas/ })).toHaveTextContent('Escolher ida e volta')
  })

  it('escolhe ida e volta, fecha sozinho e resume com a duração', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: /Datas/ }))
    expect(screen.getByText('Escolha a data de ida.')).toBeInTheDocument()
    await user.click(day(maio(3)))
    expect(screen.getByText('Agora escolha a data de volta.')).toBeInTheDocument()
    await user.click(day(maio(10)))

    expect(screen.getByTestId('valor')).toHaveTextContent('2027-05-03|2027-05-10')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    const trigger = screen.getByRole('button', { name: /Datas/ })
    expect(trigger).toHaveTextContent('3 – 10 de mai. de 2027 · 8 dias')
    // O foco volta ao botão ao fechar.
    expect(trigger).toHaveFocus()
  })

  it('clicar numa data anterior à ida recomeça a escolha (nunca gera fim < início)', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(day(maio(10)))
    await user.click(day(maio(3)))
    expect(screen.getByTestId('valor')).toHaveTextContent('|')
    expect(screen.getByTestId('valor').textContent).toBe('|')
    await user.click(day(maio(5)))

    expect(screen.getByTestId('valor')).toHaveTextContent('2027-05-03|2027-05-05')
  })

  it('Esc fecha sem alterar e devolve o foco', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['2027-05-03', '2027-05-10']} />)

    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Datas/ })).toHaveFocus()
    expect(screen.getByTestId('valor')).toHaveTextContent('2027-05-03|2027-05-10')
  })

  it('Limpar datas zera o intervalo', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['2027-05-03', '2027-05-10']} />)

    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: 'Limpar datas' }))

    expect(screen.getByTestId('valor').textContent).toBe('|')
  })

  it('o botão abre com Enter e o foco entra no calendário', async () => {
    const user = userEvent.setup()
    render(<Harness initial={['2027-05-03', '2027-05-10']} />)

    screen.getByRole('button', { name: /Datas/ }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Escolha a data de ida.')).toBeInTheDocument()
    await user.tab()
    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: /Datas/ }))
    expect(screen.getByRole('dialog')).toContainElement(
      document.activeElement instanceof HTMLElement ? document.activeElement : null,
    )
  })
})
