import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IncompleteDataError, isIncompleteDataError } from '@/lib/incomplete-data'

import { MAX_SILENT_FAILURES, useAsyncResource } from './use-async-resource'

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

  describe('recarga silenciosa', () => {
    /** Hook com a recarga silenciosa exposta e uma fila de respostas de `load`. */
    function setup(answers: (() => Promise<string>)[]) {
      let silently: () => void = () => undefined
      const queue = [...answers]
      const load = vi.fn(() => {
        const next = queue.shift()
        return next ? next() : Promise.resolve('sobra')
      })
      const subscribe = (_refetch: () => void, refetchSilently: () => void) => {
        silently = refetchSilently
        return () => undefined
      }
      const options = { errorContext: 'teste', subscribe }
      const hook = renderHook(() => useAsyncResource('x', load, options))
      const refreshSilently = async () => {
        await act(async () => {
          silently()
          await Promise.resolve()
        })
      }
      return { ...hook, refreshSilently, load }
    }

    it('uma falha silenciosa mantém os dados prontos', async () => {
      const { result, refreshSilently, load } = setup([
        () => Promise.resolve('a'),
        () => Promise.reject(new Error('rede')),
      ])
      await waitFor(() => {
        expect(result.current.status).toBe('ready')
      })
      await refreshSilently()
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(2)
      })
      expect(result.current.status).toBe('ready')
      expect(result.current.data).toBe('a')
    })

    it('erro seguido de falha silenciosa mostra o erro, sem ficar em "carregando"', async () => {
      const { result, refreshSilently, load } = setup([
        () => Promise.reject(new Error('primeira')),
        () => Promise.reject(new Error('segunda')),
      ])
      await waitFor(() => {
        expect(result.current.status).toBe('error')
      })
      await refreshSilently()
      await waitFor(() => {
        expect(load).toHaveBeenCalledTimes(2)
      })
      await waitFor(() => {
        expect(result.current.status).toBe('error')
      })
    })

    it('erro de autenticação em recarga silenciosa não é engolido', async () => {
      const expired = Object.assign(new Error('Falha ao buscar'), {
        cause: { code: 'PGRST301', message: 'JWT expired' },
      })
      const { result, refreshSilently } = setup([
        () => Promise.resolve('a'),
        () => Promise.reject(expired),
      ])
      await waitFor(() => {
        expect(result.current.status).toBe('ready')
      })
      await refreshSilently()
      await waitFor(() => {
        expect(result.current.status).toBe('error')
      })
    })

    it('falhas silenciosas seguidas acabam aparecendo', async () => {
      const failures = Array.from(
        { length: MAX_SILENT_FAILURES },
        () => () => Promise.reject(new Error('rede')),
      )
      const { result, refreshSilently, load } = setup([() => Promise.resolve('a'), ...failures])
      await waitFor(() => {
        expect(result.current.status).toBe('ready')
      })
      for (let i = 1; i < MAX_SILENT_FAILURES; i += 1) {
        await refreshSilently()
        await waitFor(() => {
          expect(load).toHaveBeenCalledTimes(i + 1)
        })
        expect(result.current.status).toBe('ready')
      }
      await refreshSilently()
      await waitFor(() => {
        expect(result.current.status).toBe('error')
      })
    })

    it('um sucesso zera a contagem de falhas', async () => {
      const fail = () => Promise.reject(new Error('rede'))
      const { result, refreshSilently, load } = setup([
        () => Promise.resolve('a'),
        fail,
        fail,
        () => Promise.resolve('b'),
        fail,
        fail,
      ])
      await waitFor(() => {
        expect(result.current.status).toBe('ready')
      })
      for (let i = 2; i <= 6; i += 1) {
        await refreshSilently()
        await waitFor(() => {
          expect(load).toHaveBeenCalledTimes(i)
        })
      }
      expect(result.current.status).toBe('ready')
    })
  })
})
