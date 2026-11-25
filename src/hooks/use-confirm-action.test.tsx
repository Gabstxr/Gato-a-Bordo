import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useConfirmAction } from './use-confirm-action'

type Failure = { ok: false; code: string }

describe('useConfirmAction', () => {
  it('fecha quando a escrita dá certo', async () => {
    const { result } = renderHook(() =>
      useConfirmAction<string, Failure>(
        () => Promise.resolve({ ok: true }),
        (failure) => failure.code,
      ),
    )
    act(() => {
      result.current.open('x')
    })
    expect(result.current.target).toBe('x')
    await act(() => result.current.confirm())
    expect(result.current.target).toBeNull()
  })

  it('mantém aberto e mostra a mensagem traduzida quando falha', async () => {
    const { result } = renderHook(() =>
      useConfirmAction<string, Failure>(
        () => Promise.resolve({ ok: false, code: 'boom' }),
        (failure) => `erro: ${failure.code}`,
      ),
    )
    act(() => {
      result.current.open('x')
    })
    await act(() => result.current.confirm())
    expect(result.current.target).toBe('x')
    expect(result.current.error).toBe('erro: boom')
  })
})
