import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IncompleteDataError, isIncompleteDataError } from '@/lib/incomplete-data'

import { useAsyncResource } from './use-async-resource'

describe('useAsyncResource', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('expõe o erro original (para telas distinguirem leitura cortada)', async () => {
    const failure = new IncompleteDataError('as despesas')
    const load = () => Promise.reject(failure)
    const { result } = renderHook(() => useAsyncResource('x', load, { errorContext: 'teste' }))
    await waitFor(() => {
      expect(result.current.status).toBe('error')
    })
    expect(result.current.status === 'error' && isIncompleteDataError(result.current.error)).toBe(
      true,
    )
  })
})
