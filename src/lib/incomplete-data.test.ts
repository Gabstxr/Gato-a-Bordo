import { describe, expect, it } from 'vitest'

import { assertComplete, IncompleteDataError } from './incomplete-data'

const rows = (n: number) => Array.from({ length: n }, (_, i) => i)

describe('assertComplete', () => {
  it('aceita quando count bate com as linhas', () => {
    expect(() => assertComplete({ data: rows(1000), count: 1000 }, 'despesas')).not.toThrow()
    expect(() => assertComplete({ data: [], count: 0 }, 'despesas')).not.toThrow()
  })

  it('lança quando count é maior que as linhas recebidas', () => {
    expect(() => assertComplete({ data: rows(1000), count: 1001 }, 'despesas')).toThrow(
      IncompleteDataError,
    )
  })

  it('sem count, trata exatamente o limite como corte', () => {
    expect(() => assertComplete({ data: rows(999), count: null }, 'x')).not.toThrow()
    expect(() => assertComplete({ data: rows(1000), count: null }, 'x')).toThrow(/incompletos/)
  })
})
