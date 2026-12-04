import { describe, expect, it } from 'vitest'

import {
  GENERIC_AUTH_ERROR,
  GENERIC_CALLBACK_ERROR,
  translateAuthError,
  translateCallbackError,
} from './auth-errors'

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

describe('translateCallbackError', () => {
  it('traduz o cancelamento e os códigos da volta do Google', () => {
    expect(translateCallbackError({ details: { error: 'access_denied' } })).toBe(
      'Você cancelou a entrada com o Google.',
    )
    expect(translateCallbackError({ code: 'bad_code_verifier' })).toMatch(/expirou/)
    expect(translateCallbackError({ details: { code: 'provider_disabled' } })).toMatch(
      /não está disponível/,
    )
    expect(translateCallbackError({ details: { code: 'signup_disabled' } })).toMatch(
      /cadastro de novas contas/,
    )
  })

  it('sem código conhecido, mensagem genérica sem detalhes técnicos', () => {
    const result = translateCallbackError({
      message: 'Unable to exchange external code: 4/0Ab...',
      details: { error: 'server_error', code: 'unexpected_failure' },
    })
    expect(result).toBe(GENERIC_CALLBACK_ERROR)
  })
})
