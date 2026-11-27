import { describe, expect, it } from 'vitest'

import { isAuthFailure } from './request-failure'

describe('isAuthFailure', () => {
  it('reconhece 401, PGRST30x e mensagens de JWT, inclusive em cause', () => {
    expect(isAuthFailure({ status: 401 })).toBe(true)
    expect(isAuthFailure({ code: 'PGRST301' })).toBe(true)
    expect(isAuthFailure({ message: 'JWT expired' })).toBe(true)
    expect(isAuthFailure(new Error('x', { cause: { code: 'PGRST303' } }))).toBe(true)
  })

  it('não confunde outras falhas com autenticação', () => {
    expect(isAuthFailure(new TypeError('Failed to fetch'))).toBe(false)
    expect(isAuthFailure({ status: 500, code: '23505' })).toBe(false)
    expect(isAuthFailure(null)).toBe(false)
    expect(isAuthFailure('jwt')).toBe(false)
  })
})
