import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { SignInResult } from './auth-context'
import { SignInForm } from './sign-in-form'

describe('SignInForm', () => {
  it('ao enviar vazio, mostra erros associados aos campos e não envia', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async (): Promise<SignInResult> => ({ ok: true }))
    render(<SignInForm onSubmit={onSubmit} />)

    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    const email = screen.getByLabelText('E-mail')
    const password = screen.getByLabelText('Senha')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Informe seu e-mail.')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription('Informe sua senha.')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('valida o formato do e-mail', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async (): Promise<SignInResult> => ({ ok: true }))
    render(<SignInForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('E-mail'), 'sem-arroba')
    await user.type(screen.getByLabelText('Senha'), 'qualquer')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription(/e-mail válido/)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('envia os valores e mostra a mensagem traduzida quando o servidor recusa', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async (): Promise<SignInResult> => ({
      ok: false,
      message: 'E-mail ou senha incorretos.',
    }))
    render(<SignInForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('E-mail'), '  ana@exemplo.com ')
    await user.type(screen.getByLabelText('Senha'), 'segredo123')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(onSubmit).toHaveBeenCalledWith({ email: 'ana@exemplo.com', password: 'segredo123' })
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.')
  })
})
