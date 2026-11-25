import { describe, expect, it } from 'vitest'

import { buildInviteLink, readInviteToken } from './invite-link'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'

describe('buildInviteLink', () => {
  it('põe o token no hash, não na query', () => {
    const link = buildInviteLink('https://tripbook.example', TOKEN)
    expect(link).toBe(`https://tripbook.example/convite#${TOKEN}`)
    expect(new URL(link).search).toBe('')
  })
})

describe('readInviteToken', () => {
  it('lê o token do hash', () => {
    expect(readInviteToken(`#${TOKEN}`)).toBe(TOKEN)
  })

  it('normaliza maiúsculas', () => {
    expect(readInviteToken(`#${TOKEN.toUpperCase()}`)).toBe(TOKEN)
  })

  it('hash vazio, curto, longo ou com caracteres inválidos vira null', () => {
    expect(readInviteToken('')).toBeNull()
    expect(readInviteToken('#')).toBeNull()
    expect(readInviteToken('#abc')).toBeNull()
    expect(readInviteToken(`#${TOKEN}0`)).toBeNull()
    expect(readInviteToken(`#${TOKEN.slice(0, 63)}z`)).toBeNull()
    expect(readInviteToken('#access_token=x&type=recovery')).toBeNull()
  })
})
