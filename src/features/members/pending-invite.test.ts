import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearPendingInvite,
  PENDING_INVITE_KEY,
  PENDING_INVITE_TTL_MS,
  readPendingInvite,
  resolvePostAuthDestination,
  savePendingInvite,
} from './pending-invite'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90'
const T0 = 1_800_000_000_000

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('pending invite store', () => {
  it('salva e lê o token sob uma única chave', () => {
    savePendingInvite(TOKEN, T0)
    expect(Object.keys(localStorage)).toEqual([PENDING_INVITE_KEY])
    expect(readPendingInvite(T0 + 1000)).toBe(TOKEN)
  })

  it('expira depois de 1 hora e remove a entrada', () => {
    savePendingInvite(TOKEN, T0)
    expect(readPendingInvite(T0 + PENDING_INVITE_TTL_MS - 1)).toBe(TOKEN)
    expect(readPendingInvite(T0 + PENDING_INVITE_TTL_MS)).toBeNull()
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull()
  })

  it('clear remove a entrada', () => {
    savePendingInvite(TOKEN, T0)
    clearPendingInvite()
    expect(readPendingInvite(T0)).toBeNull()
  })

  it('sem entrada: null', () => {
    expect(readPendingInvite(T0)).toBeNull()
  })

  it.each([
    ['JSON corrompido', '{não é json'],
    ['token fora do formato', JSON.stringify({ token: 'curto', savedAt: T0 })],
    ['sem savedAt', JSON.stringify({ token: TOKEN })],
    [
      'savedAt no futuro',
      JSON.stringify({ token: TOKEN, savedAt: T0 + 10 * PENDING_INVITE_TTL_MS }),
    ],
    ['formato inesperado', JSON.stringify([TOKEN])],
    ['null', 'null'],
  ])('descarta entrada inválida: %s', (_name, raw) => {
    localStorage.setItem(PENDING_INVITE_KEY, raw)
    expect(readPendingInvite(T0)).toBeNull()
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull()
  })

  it('storage que lança (modo privado) nunca quebra', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(() => {
      savePendingInvite(TOKEN, T0)
    }).not.toThrow()
    expect(readPendingInvite(T0)).toBeNull()
    expect(() => {
      clearPendingInvite()
    }).not.toThrow()
  })
})

describe('resolvePostAuthDestination', () => {
  it('para explícito vence o convite pendente', () => {
    savePendingInvite(TOKEN)
    expect(resolvePostAuthDestination('/conta')).toBe('/conta')
  })

  it('sem para e com convite pendente: /convite (sem token)', () => {
    savePendingInvite(TOKEN)
    expect(resolvePostAuthDestination(null)).toBe('/convite')
  })

  it('sem para e sem convite: destino padrão', () => {
    expect(resolvePostAuthDestination(null)).toBe('/viagens')
  })

  it('para inseguro cai no padrão', () => {
    expect(resolvePostAuthDestination('//evil.com')).toBe('/viagens')
  })
})
