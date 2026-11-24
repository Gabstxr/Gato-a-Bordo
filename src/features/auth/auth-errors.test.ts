import { describe, expect, it } from 'vitest'

import { GENERIC_AUTH_ERROR, translateAuthError } from './auth-errors'

describe('translateAuthError', () => {
  it('traduz pelo código do erro', () => {
    expect(translateAuthError({ code: 'invalid_credentials' })).toBe('E-mail ou senha incorretos.')
    expect(translateAuthError({ code: 'email_not_confirmed' })).toMatch(/não foi confirmado/)
    expect(translateAuthError({ code: 'user_already_exists' })).toMatch(/Já existe uma conta/)
  })

  it('traduz mensagens antigas sem código', () => {
    expect(translateAuthError({ message: 'Invalid login credentials' })).toBe(
      'E-mail ou senha incorretos.',
    )
    expect(translateAuthError({ message: 'User already registered' })).toMatch(/Já existe/)
  })

  it('usa a mensagem genérica e não vaza detalhes técnicos', () => {
    const result = translateAuthError({
      code: 'unexpected_failure',
      message: 'TypeError: Failed to fetch at https://xyz.supabase.co',
    })
    expect(result).toBe(GENERIC_AUTH_ERROR)
    expect(result).not.toMatch(/supabase|fetch/i)
  })
})
