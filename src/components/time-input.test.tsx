import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { TimeInput } from './time-input'

describe('TimeInput', () => {
  it('é um campo de horário com o relógio no fim e repassa o ref', () => {
    const ref = createRef<HTMLInputElement>()
    render(<TimeInput aria-label="Início" ref={ref} defaultValue="09:30" />)
    const input = screen.getByLabelText('Início')
    expect(input).toHaveAttribute('type', 'time')
    expect(input).toHaveValue('09:30')
    expect(ref.current).toBe(input)
    expect(input.parentElement?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })

  it('clicar no campo abre o seletor do navegador; sem suporte, nada quebra', async () => {
    const user = userEvent.setup()
    render(<TimeInput aria-label="Fim" />)
    const input = screen.getByLabelText<HTMLInputElement>('Fim')
    const showPicker = vi.fn()
    input.showPicker = showPicker
    await user.click(input)
    expect(showPicker).toHaveBeenCalledTimes(1)

    input.showPicker = () => {
      throw new DOMException('sem gesto', 'NotAllowedError')
    }
    await user.click(input)
    expect(input).toBeInTheDocument()
  })

  it('desativado: não abre o seletor', async () => {
    const user = userEvent.setup()
    render(<TimeInput aria-label="Início" disabled />)
    const input = screen.getByLabelText<HTMLInputElement>('Início')
    const showPicker = vi.fn()
    input.showPicker = showPicker
    await user.click(input)
    expect(showPicker).not.toHaveBeenCalled()
  })
})
