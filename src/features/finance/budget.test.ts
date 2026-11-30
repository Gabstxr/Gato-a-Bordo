import { describe, expect, it } from 'vitest'

import { budgetUsage } from './budget'

describe('budgetUsage', () => {
  it('percentual para baixo; estouro decidido em centavos', () => {
    expect(budgetUsage(94_999, 100_000)).toEqual({ percent: 94, over: false })
    expect(budgetUsage(100_000, 100_000)).toEqual({ percent: 100, over: false })
    expect(budgetUsage(100_001, 100_000)).toEqual({ percent: 100, over: true })
    expect(budgetUsage(120_000, 100_000)).toEqual({ percent: 120, over: true })
  })

  it('sem orçamento positivo, null', () => {
    expect(budgetUsage(100, null)).toBeNull()
    expect(budgetUsage(100, 0)).toBeNull()
  })
})
