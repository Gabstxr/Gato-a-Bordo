import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PENDING_INVITE_KEY } from '@/features/members/pending-invite'
import { fakeSession, testClient } from '@/test/fake-auth'

import { AuthProvider } from './auth-provider'
import { useAuth } from './use-auth'

type Listener = (event: AuthChangeEvent, session: Session | null) => void | Promise<void>

function StatusProbe() {
  const auth = useAuth()
  return (
    <p>
      status: {auth.status}
      {auth.status === 'signed-in' ? ` · usuário ${auth.user.id}` : null}
    </p>
  )
}

/** Cliente de teste com `onAuthStateChange` controlado. */
function clientWithAuthEvents() {
  const client = testClient()
  let listener: Listener | null = null
  const unsubscribe = vi.fn()
  const onAuthStateChange = vi
    .spyOn(client.auth, 'onAuthStateChange')
    .mockImplementation((callback: Listener) => {
      listener = callback
      return { data: { subscription: { id: 'inscricao-teste', callback, unsubscribe } } }
    })
  function emit(event: AuthChangeEvent, session: Session | null) {
    void listener?.(event, session)
  }
  return { client, emit, unsubscribe, onAuthStateChange }
}

describe('AuthProvider', () => {
  it('signOut limpa o convite pendente guardado', async () => {
    localStorage.setItem(PENDING_INVITE_KEY, '{"token":"x","savedAt":1}')
    const { client } = clientWithAuthEvents()
    vi.spyOn(client.auth, 'signOut').mockResolvedValue({ error: null })
    function SignOutButton() {
      const { signOut } = useAuth()
      return <button onClick={() => void signOut()}>Sair</button>
    }
    render(
      <AuthProvider client={client}>
        <SignOutButton />
      </AuthProvider>,
    )
    await act(async () => {
      screen.getByRole('button', { name: 'Sair' }).click()
    })
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull()
  })

  it('SIGNED_OUT (sessão expirada ou outra aba) limpa o convite pendente; INITIAL_SESSION sem sessão não', () => {
    localStorage.setItem(PENDING_INVITE_KEY, '{"token":"x","savedAt":1}')
    const { client, emit } = clientWithAuthEvents()
    render(
      <AuthProvider client={client}>
        <StatusProbe />
      </AuthProvider>,
    )
    act(() => emit('INITIAL_SESSION', null))
    expect(localStorage.getItem(PENDING_INVITE_KEY)).not.toBeNull()

    act(() => emit('SIGNED_OUT', null))
    expect(localStorage.getItem(PENDING_INVITE_KEY)).toBeNull()
  })

  it('sem cliente (backend não configurado), fica em "unconfigured"', () => {
    render(
      <AuthProvider client={null}>
        <StatusProbe />
      </AuthProvider>,
    )
    expect(screen.getByText('status: unconfigured')).toBeInTheDocument()
  })

  it('acompanha os eventos de sessão', () => {
    const { client, emit } = clientWithAuthEvents()
    render(
      <AuthProvider client={client}>
        <StatusProbe />
      </AuthProvider>,
    )
    expect(screen.getByText('status: loading')).toBeInTheDocument()

    act(() => emit('INITIAL_SESSION', null))
    expect(screen.getByText('status: signed-out')).toBeInTheDocument()

    const session = fakeSession('11111111-1111-4111-8111-111111111111')
    act(() => emit('SIGNED_IN', session))
    expect(
      screen.getByText('status: signed-in · usuário 11111111-1111-4111-8111-111111111111'),
    ).toBeInTheDocument()

    act(() => emit('SIGNED_OUT', null))
    expect(screen.getByText('status: signed-out')).toBeInTheDocument()
  })

  it('cancela a inscrição ao desmontar', () => {
    const { client, unsubscribe, onAuthStateChange } = clientWithAuthEvents()
    const { unmount } = render(
      <AuthProvider client={client}>
        <StatusProbe />
      </AuthProvider>,
    )
    expect(onAuthStateChange).toHaveBeenCalledTimes(1)
    expect(unsubscribe).not.toHaveBeenCalled()

    unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
