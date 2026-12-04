import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import type { AuthActionResult } from './auth-context'
import { AuthProvider } from './auth-provider'
import { useAuth } from './use-auth'

type Listener = (event: AuthChangeEvent, session: Session | null) => void | Promise<void>

function Probe({ onResult }: { onResult: (result: AuthActionResult) => void }) {
  const auth = useAuth()
  return (
    <button onClick={() => void auth.deleteAccount('senha-atual').then(onResult)}>excluir</button>
  )
}

async function runDelete(respond: FakeRoute['respond']) {
  const fetch = fakeFetch([{ method: 'POST', path: '/functions/v1/delete-account', respond }])
  const client = testClient(fetch)
  let listener: Listener | null = null
  vi.spyOn(client.auth, 'onAuthStateChange').mockImplementation((callback: Listener) => {
    listener = callback
    return { data: { subscription: { id: 'inscricao-teste', callback, unsubscribe: vi.fn() } } }
  })
  const signOut = vi.spyOn(client.auth, 'signOut').mockResolvedValue({ error: null })
  const onResult = vi.fn()
  render(
    <AuthProvider client={client}>
      <Probe onResult={onResult} />
    </AuthProvider>,
  )
  act(() => void listener?.('INITIAL_SESSION', fakeSession()))
  await act(async () => {
    screen.getByRole('button', { name: 'excluir' }).click()
  })
  await vi.waitFor(() => {
    expect(onResult).toHaveBeenCalled()
  })
  return { fetch, signOut, onResult }
}

describe('AuthProvider: excluir conta', () => {
  it('chama a função com a senha e, com sucesso, sai só neste navegador', async () => {
    const { fetch, signOut, onResult } = await runDelete({ status: 200, body: { deleted: true } })

    expect(calledRoutes(fetch)).toEqual(['POST /functions/v1/delete-account'])
    const init = fetch.mock.calls[0]?.[1]
    expect(JSON.parse(String(init?.body))).toEqual({ password: 'senha-atual' })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(onResult).toHaveBeenCalledWith({ ok: true })
  })

  it.each([
    [403, 'Senha atual incorreta.'],
    [429, 'Muitas tentativas. Espere alguns minutos e tente de novo.'],
    [401, 'Sua sessão expirou. Entre de novo e tente outra vez.'],
    [502, 'Não deu certo agora. Confira sua internet e tente de novo.'],
    [500, 'Não deu certo agora. Confira sua internet e tente de novo.'],
  ])('resposta %i: não sai da sessão e explica', async (status, message) => {
    const { signOut, onResult } = await runDelete({ status, body: { error: 'x' } })
    expect(signOut).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledWith({ ok: false, message })
  })

  it('assinatura não cancelada: explica que a conta continua', async () => {
    const { signOut, onResult } = await runDelete({
      status: 502,
      body: { error: 'subscription_not_canceled' },
    })
    expect(signOut).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledWith({
      ok: false,
      message: expect.stringMatching(/cancelar sua assinatura.*a conta não foi excluída/),
    })
  })

  it('falha de rede: não sai da sessão', async () => {
    const { signOut, onResult } = await runDelete('network-error')
    expect(signOut).not.toHaveBeenCalled()
    expect(onResult).toHaveBeenCalledWith({
      ok: false,
      message: 'Não deu certo agora. Confira sua internet e tente de novo.',
    })
  })
})
