import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { isUuid } from '@/features/trips/trips-api'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch } from '@/test/fake-fetch'

import { NewTripPage } from './new-trip-page'

/** Nome acessível do botão do dia (evita casar "13" ao buscar "3"). */
function maio(day: number) {
  return new RegExp(`(^| )${String(day)} de maio de 2027`)
}

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  vi.stubEnv('VITE_UNSPLASH_ACCESS_KEY', '')
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 4, 1) })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('NewTripPage', () => {
  it('reenvio depois de falha de rede: manda o mesmo id da viagem', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: '/rest/v1/trips', respond: 'network-error' }])
    const router = createMemoryRouter([{ path: 'viagens/nova', element: <NewTripPage /> }], {
      initialEntries: ['/viagens/nova'],
    })
    render(
      <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )
    const user = userEvent.setup()

    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa')
    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: maio(3) }))
    await user.click(screen.getByRole('button', { name: maio(10) }))
    const submit = screen.getByRole('button', { name: 'Criar viagem' })

    await user.click(submit)
    await screen.findByText(/Sem conexão com o servidor/)
    await user.click(submit)
    await waitFor(() => {
      expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips', 'POST /rest/v1/trips'])
    })

    const ids = fetch.mock.calls.map(([, init]) => {
      const body: unknown = JSON.parse(String(init?.body))
      return typeof body === 'object' && body !== null && 'id' in body ? body.id : undefined
    })
    const [first, second] = ids
    expect(typeof first === 'string' && isUuid(first)).toBe(true)
    expect(second).toBe(first)
  })
})
