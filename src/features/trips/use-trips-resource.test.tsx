import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TripbookClient } from '@/lib/supabase'
import { testClient } from '@/test/fake-auth'

import { notifyTripsChanged } from './trips-events'
import { useTripsResource } from './use-trips-resource'

/** Promessa controlada manualmente. */
function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** `load` que devolve, em ordem, as promessas criadas a cada chamada. */
function controlledLoad<T>() {
  const pending: Array<ReturnType<typeof deferred<T>>> = []
  const load = vi.fn((_client: TripbookClient) => {
    const next = deferred<T>()
    pending.push(next)
    return next.promise
  })
  return { load, pending }
}

const client = testClient()

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useTripsResource', () => {
  it('começa carregando e fica pronto com a resposta', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result } = renderHook(() => useTripsResource(client, 'u1', load))

    expect(result.current.status).toBe('loading')
    await act(async () => pending[0]?.resolve('dados u1'))
    expect(result.current).toMatchObject({ status: 'ready', data: 'dados u1' })
  })

  it('descarta a resposta obsoleta quando o escopo (usuário) muda', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result, rerender } = renderHook(
      ({ scope }: { scope: string }) => useTripsResource(client, scope, load),
      { initialProps: { scope: 'u1' } },
    )

    rerender({ scope: 'u2' })
    expect(load).toHaveBeenCalledTimes(2)

    // A resposta do usuário anterior chega depois da troca: deve ser ignorada.
    await act(async () => pending[0]?.resolve('dados u1'))
    expect(result.current.status).toBe('loading')
    expect(result.current.data).toBeUndefined()

    await act(async () => pending[1]?.resolve('dados u2'))
    expect(result.current).toMatchObject({ status: 'ready', data: 'dados u2' })
  })

  it('erro vira status "error" e retry busca de novo', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result } = renderHook(() => useTripsResource(client, 'u1', load))

    await act(async () => pending[0]?.reject(new Error('falhou')))
    expect(result.current.status).toBe('error')

    act(() => result.current.retry())
    expect(result.current.status).toBe('loading')
    await act(async () => pending[1]?.resolve('de novo'))
    expect(result.current).toMatchObject({ status: 'ready', data: 'de novo' })
  })

  it('recarrega com notifyTripsChanged mantendo os dados atuais até a nova resposta', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result } = renderHook(() => useTripsResource(client, 'u1', load))
    await act(async () => pending[0]?.resolve('v1'))

    act(() => notifyTripsChanged())
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(result.current).toMatchObject({ status: 'ready', data: 'v1' })

    await act(async () => pending[1]?.resolve('v2'))
    expect(result.current).toMatchObject({ status: 'ready', data: 'v2' })
  })

  it('uma recarga mais nova vence uma resposta antiga que chega depois', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result } = renderHook(() => useTripsResource(client, 'u1', load))
    act(() => notifyTripsChanged())
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))

    await act(async () => pending[1]?.resolve('nova'))
    await act(async () => pending[0]?.resolve('antiga'))
    expect(result.current).toMatchObject({ status: 'ready', data: 'nova' })
  })

  it('após desmontar, não reage a respostas nem a notificações', async () => {
    const { load, pending } = controlledLoad<string>()
    const { result, unmount } = renderHook(() => useTripsResource(client, 'u1', load))
    unmount()

    await act(async () => pending[0]?.resolve('tarde demais'))
    act(() => notifyTripsChanged())

    expect(load).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('loading')
  })

  it('sem cliente ou sem escopo, não busca', () => {
    const { load } = controlledLoad<string>()
    renderHook(() => useTripsResource(null, 'u1', load))
    renderHook(() => useTripsResource(client, null, load))
    expect(load).not.toHaveBeenCalled()
  })
})
