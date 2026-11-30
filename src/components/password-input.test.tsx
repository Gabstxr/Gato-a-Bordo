import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { PasswordInput } from './password-input'

describe('PasswordInput', () => {
  it('mostra e oculta a senha sem perder o valor', async () => {
    const user = userEvent.setup()
    render(
      <>
        <label htmlFor="senha">Senha</label>
        <PasswordInput id="senha" autoComplete="current-password" />
      </>,
    )
    const input = screen.getByLabelText('Senha')
    const toggle = screen.getByRole('button', { name: 'Mostrar senha' })
    expect(input).toHaveAttribute('type', 'password')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'senha')

    await user.type(input, 'segredo1')
    await user.click(toggle)
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveValue('segredo1')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await user.click(toggle)
    expect(input).toHaveAttribute('type', 'password')
  })

  it('botão desligado junto com o campo', () => {
    render(<PasswordInput id="s" aria-label="Senha" disabled />)
    expect(screen.getByRole('button', { name: 'Mostrar senha' })).toBeDisabled()
  })
})
