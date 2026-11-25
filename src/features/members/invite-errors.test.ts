import { describe, expect, it } from 'vitest'

import {
  INVITE_ERROR_CODES,
  inviteErrorMessage,
  isTerminalInviteError,
  parseInviteError,
} from './invite-errors'

describe('parseInviteError', () => {
  it.each(INVITE_ERROR_CODES)('reconhece o código %s', (code) => {
    expect(parseInviteError({ message: code, code: 'P0001' })).toBe(code)
  })

  it('papel fora do enum (22P02) vira invalid_invite_role', () => {
    expect(
      parseInviteError({ message: 'invalid input value for enum trip_role: "x"', code: '22P02' }),
    ).toBe('invalid_invite_role')
  })

  it('mensagem desconhecida, vazia ou ausente vira unknown', () => {
    expect(parseInviteError({ message: 'boom' })).toBe('unknown')
    expect(parseInviteError({})).toBe('unknown')
    expect(parseInviteError(null)).toBe('unknown')
    expect(parseInviteError(undefined)).toBe('unknown')
  })
})

describe('inviteErrorMessage', () => {
  it.each([...INVITE_ERROR_CODES, 'unknown' as const])(
    'traduz %s para pt-BR, sem expor o código técnico',
    (key) => {
      const message = inviteErrorMessage(key)
      expect(message.length).toBeGreaterThan(10)
      expect(message).not.toMatch(/invite_|not_authenticated|already_member|not_trip_owner/)
    },
  )

  it('mensagens principais', () => {
    expect(inviteErrorMessage('invite_expired')).toMatch(/expirou/)
    expect(inviteErrorMessage('invite_revoked')).toMatch(/cancelado/)
    expect(inviteErrorMessage('invite_used')).toMatch(/já foi usado/)
    expect(inviteErrorMessage('already_member')).toMatch(/já faz parte/)
    expect(inviteErrorMessage('too_many_pending_invites')).toMatch(/Revogue alguns/)
  })
})

describe('isTerminalInviteError', () => {
  it('só os erros em que o convite não serve mais são terminais', () => {
    expect(isTerminalInviteError('invite_expired')).toBe(true)
    expect(isTerminalInviteError('already_member')).toBe(true)
    expect(isTerminalInviteError('unknown')).toBe(false)
    expect(isTerminalInviteError('not_authenticated')).toBe(false)
  })
})
