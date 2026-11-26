import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { testClient } from '@/test/fake-auth'
import { scriptedFetch, type ScriptedCall, type ScriptedReply } from '@/test/fake-scripted-fetch'

import {
  JOURNAL_PHOTO_REFRESH_MAX,
  JOURNAL_PHOTO_SIGN_MAX_FAILURES,
  JOURNAL_PHOTO_URL_CHECK_MS,
  JOURNAL_PHOTO_URL_REFRESH_MS,
  useJournalPhotoUrls,
} from './use-journal-photo-urls'

const SIGN = '/storage/v1/object/sign/trip-journal'

/** Responde a assinatura; `failing` = caminhos que voltam sem URL; `version` muda a cada chamada. */
function signer(failing: () => ReadonlySet<string> = () => new Set()) {
  let version = 0
  return scriptedFetch((call: ScriptedCall): ScriptedReply => {
    if (call.path !== SIGN) return undefined
    version += 1
    const paths = (call.json as { paths: string[] }).paths
    return {
      status: 200,
      body: paths.map((path) =>
        failing().has(path)
          ? { error: 'not found', path, signedURL: null }
          : {
              error: null,
              path,
              signedURL: `/object/sign/trip-journal/${path}?v=${String(version)}`,
            },
      ),
    }
  })
}

const signedPaths = (calls: readonly ScriptedCall[]) =>
  calls.filter((call) => call.path === SIGN).map((call) => (call.json as { paths: string[] }).paths)

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useJournalPhotoUrls', () => {
  it('assina uma vez e não repete enquanto a URL vale', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a', 'b']))
    await advance(0)
    expect(result.current.urls.get('a')).toMatch(/\?v=1$/)
    expect(signedPaths(api.calls)).toEqual([['a', 'b']])

    await advance(JOURNAL_PHOTO_URL_REFRESH_MS - JOURNAL_PHOTO_URL_CHECK_MS * 2)
    expect(signedPaths(api.calls)).toHaveLength(1)
  })

  it('reassina depois de ~50 min, mantendo a URL antiga até a nova chegar', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    expect(result.current.urls.get('a')).toMatch(/\?v=1$/)

    await advance(JOURNAL_PHOTO_URL_REFRESH_MS + JOURNAL_PHOTO_URL_CHECK_MS)
    expect(signedPaths(api.calls)).toEqual([['a'], ['a']])
    expect(result.current.urls.get('a')).toMatch(/\?v=2$/)
  })

  it('se a reassinatura falha, não troca a URL por null', async () => {
    let failing = false
    const api = signer(() => (failing ? new Set(['a']) : new Set()))
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    failing = true
    await advance(JOURNAL_PHOTO_URL_REFRESH_MS + JOURNAL_PHOTO_URL_CHECK_MS)
    expect(result.current.urls.get('a')).toMatch(/\?v=1$/)
  })

  it('caminho que veio null é tentado de novo, no máximo algumas vezes', async () => {
    const api = signer(() => new Set(['a']))
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    expect(result.current.urls.get('a')).toBeNull()

    await advance(JOURNAL_PHOTO_URL_CHECK_MS * 20)
    expect(signedPaths(api.calls)).toHaveLength(JOURNAL_PHOTO_SIGN_MAX_FAILURES)
    expect(result.current.urls.get('a')).toBeNull()
  })

  it('caminho null volta a ser tentado, e se recupera, quando a lista de caminhos muda', async () => {
    let failing = new Set(['a'])
    const api = signer(() => failing)
    const client = testClient(api.fetch)
    const { result, rerender } = renderHook(
      ({ paths }: { paths: string[] }) => useJournalPhotoUrls(client, paths),
      { initialProps: { paths: ['a'] } },
    )
    await advance(JOURNAL_PHOTO_URL_CHECK_MS * 20)
    expect(signedPaths(api.calls)).toHaveLength(JOURNAL_PHOTO_SIGN_MAX_FAILURES)

    failing = new Set()
    rerender({ paths: ['a', 'b'] })
    await advance(0)
    expect(result.current.urls.get('a')).toMatch(/\?v=/)
    expect(result.current.urls.get('b')).toMatch(/\?v=/)
  })

  it('refresh reassina o caminho (erro de carregamento do img)', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    act(() => {
      result.current.refresh('a')
    })
    await advance(0)
    expect(signedPaths(api.calls)).toEqual([['a'], ['a']])
    expect(result.current.urls.get('a')).toMatch(/\?v=2$/)
  })

  it('refresh não entra em loop: limita as reassinaturas por janela', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    for (let index = 0; index < JOURNAL_PHOTO_REFRESH_MAX + 4; index += 1) {
      act(() => {
        result.current.refresh('a')
      })
      await advance(0)
    }
    // 1 assinatura inicial + o máximo de refreshes.
    expect(signedPaths(api.calls)).toHaveLength(1 + JOURNAL_PHOTO_REFRESH_MAX)
  })

  it('refresh ignora pedido enquanto a mesma assinatura está em andamento', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { result } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    act(() => {
      result.current.refresh('a')
      result.current.refresh('a')
    })
    await advance(0)
    expect(signedPaths(api.calls)).toHaveLength(1)
  })

  it('não atualiza nada depois de desmontar e para o timer', async () => {
    const api = signer()
    const client = testClient(api.fetch)
    const { unmount } = renderHook(() => useJournalPhotoUrls(client, ['a']))
    await advance(0)
    unmount()
    await advance(JOURNAL_PHOTO_URL_REFRESH_MS * 2)
    expect(signedPaths(api.calls)).toHaveLength(1)
  })
})
