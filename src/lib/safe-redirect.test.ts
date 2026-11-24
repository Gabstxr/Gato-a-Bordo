import { describe, expect, it } from 'vitest'

import { buildSignInPath, DEFAULT_AFTER_SIGN_IN, getSafeRedirect } from './safe-redirect'

describe('getSafeRedirect', () => {
  it.each(['/viagens', '/viagens/nova', '/conta', '/viagens/abc?aba=1#topo', '/'])(
    'aceita o caminho interno %j',
    (path) => {
      expect(getSafeRedirect(path)).toBe(path)
    },
  )

  it.each([
    'https://malicioso.example',
    'http://malicioso.example/viagens',
    '//malicioso.example',
    '//malicioso.example/viagens',
    '/\\malicioso.example',
    '\\\\malicioso.example',
    'javascript:alert(1)',
    'viagens',
    '/viagens\n//malicioso.example',
    ' /viagens',
  ])('recusa %j e usa o padrão', (value) => {
    expect(getSafeRedirect(value)).toBe(DEFAULT_AFTER_SIGN_IN)
  })

  it.each([
    '/%2F%2Fevil.com',
    '/%2f%2fevil.com',
    '/%5C%5Cevil.com',
    '/..//evil.com',
    '/../evil.com',
    '/viagens/../../evil.com',
    '/./viagens',
    '/viagens//nova',
    '/\tevil.com',
    '/\nevil.com',
    '/viagens\t',
  ])('recusa o caso-limite %j', (value) => {
    expect(getSafeRedirect(value)).toBe(DEFAULT_AFTER_SIGN_IN)
  })

  it('aceita "//" e "%2F" fora do caminho (busca ou hash)', () => {
    expect(getSafeRedirect('/viagens?volta=//x')).toBe('/viagens?volta=//x')
    expect(getSafeRedirect('/viagens#%2F')).toBe('/viagens#%2F')
  })

  it('usa o padrão quando não há destino', () => {
    expect(getSafeRedirect(null)).toBe(DEFAULT_AFTER_SIGN_IN)
    expect(getSafeRedirect(undefined)).toBe(DEFAULT_AFTER_SIGN_IN)
    expect(getSafeRedirect('')).toBe(DEFAULT_AFTER_SIGN_IN)
  })

  it('aceita um padrão personalizado', () => {
    expect(getSafeRedirect('//x', '/')).toBe('/')
  })
})

describe('buildSignInPath', () => {
  it('codifica o destino', () => {
    expect(buildSignInPath('/viagens')).toBe('/entrar?para=%2Fviagens')
    expect(buildSignInPath('/viagens/nova?x=1')).toBe('/entrar?para=%2Fviagens%2Fnova%3Fx%3D1')
  })
})
