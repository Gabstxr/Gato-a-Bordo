import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { Trip } from '@/features/trips/types'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { imageFile } from '@/test/fake-image'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { TripEditPage } from './trip-edit-page'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Férias',
  destination: 'Lisboa',
  startDate: '2027-07-01',
  endDate: '2027-07-10',
  currency: 'EUR',
  budgetCents: 450000,
}

function role(value: string): FakeRoute {
  return {
    method: 'GET',
    path: '/rest/v1/trip_members',
    respond: { status: 200, body: [{ role: value }] },
  }
}

function renderPage(routes: FakeRoute[], isExample = false) {
  const fetch = fakeFetch(routes)
  const router = createMemoryRouter(
    [
      { path: 'viagens', element: <p>Lista de viagens</p> },
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip: TRIP, isExample }} />,
        children: [
          { index: true, element: <p>Página da visão geral</p> },
          { path: 'editar', element: <TripEditPage /> },
        ],
      },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/editar`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return fetch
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

describe('TripEditPage', () => {
  it('viagem de exemplo: explica que não pode ser editada e não busca nada', () => {
    const fetch = renderPage([], true)
    expect(screen.getByText(/A viagem de exemplo não pode ser editada/)).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('viewer: não vê o formulário', async () => {
    renderPage([role('viewer')])
    expect(await screen.findByText(/Só o dono ou um editor/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument()
  })

  it('falha ao buscar o papel: estado de erro', async () => {
    renderPage([
      {
        method: 'GET',
        path: '/rest/v1/trip_members',
        respond: { status: 500, body: { message: 'boom' } },
      },
    ])
    expect(await screen.findByText('Não conseguimos abrir a edição')).toBeInTheDocument()
  })

  it('editor: formulário preenchido; salvar grava e volta à visão geral', async () => {
    const fetch = renderPage([
      role('editor'),
      {
        method: 'PATCH',
        path: '/rest/v1/trips',
        respond: { status: 200, body: [{ id: TRIP_ID }] },
      },
    ])
    const user = userEvent.setup()

    const title = await screen.findByLabelText('Título')
    expect(title).toHaveValue('Férias')
    expect(screen.getByLabelText(/Orçamento/)).toHaveValue('4500,00')
    await user.clear(title)
    await user.type(title, 'Férias de julho')
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))

    expect(await screen.findByText('Página da visão geral')).toBeInTheDocument()
    expect(calledRoutes(fetch)).toContain('PATCH /rest/v1/trips')
    const patch = fetch.mock.calls.find(([, init]) => init?.method === 'PATCH')
    const body: unknown = JSON.parse(String(patch?.[1]?.body))
    expect(body).toEqual({
      title: 'Férias de julho',
      destination: 'Lisboa',
      start_date: '2027-07-01',
      end_date: '2027-07-10',
      currency: 'EUR',
      budget_cents: 450000,
    })
  })

  it('moeda travada: mostra o motivo e fica na edição', async () => {
    renderPage([
      role('owner'),
      {
        method: 'PATCH',
        path: '/rest/v1/trips',
        respond: { status: 400, body: { code: 'P0001', message: 'currency_locked' } },
      },
    ])
    const user = userEvent.setup()
    await screen.findByLabelText('Título')
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))

    expect(await screen.findByText(/A moeda não muda depois que a viagem tem/)).toBeInTheDocument()
    expect(screen.queryByText('Página da visão geral')).not.toBeInTheDocument()
  })

  it('envio da nova capa falha: fica na edição e diz que a capa anterior continua', async () => {
    const fetch = renderPage([
      role('editor'),
      {
        method: 'PATCH',
        path: '/rest/v1/trips',
        respond: { status: 200, body: [{ id: TRIP_ID }] },
      },
      { method: 'POST', path: '/storage/v1/object/trip-covers/', respond: 'network-error' },
    ])
    const user = userEvent.setup()
    await screen.findByLabelText('Título')
    await user.upload(
      screen.getByLabelText(/Escolher uma foto/),
      imageFile('capa.webp', 'image/webp'),
    )
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))

    expect(
      await screen.findByText(/a nova capa não subiu. A capa anterior continua/),
    ).toBeInTheDocument()
    expect(screen.queryByText('Página da visão geral')).not.toBeInTheDocument()
    expect(calledRoutes(fetch)).toContain('PATCH /rest/v1/trips')
  })

  it('perdeu o papel de editor antes de salvar: explica em vez de pedir para tentar de novo', async () => {
    renderPage([
      role('editor'),
      { method: 'PATCH', path: '/rest/v1/trips', respond: { status: 200, body: [] } },
    ])
    const user = userEvent.setup()
    await screen.findByLabelText('Título')
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))
    expect(await screen.findByText(/Você não pode mais editar esta viagem/)).toBeInTheDocument()
  })

  it('editor não vê "Excluir viagem"', async () => {
    renderPage([role('editor')])
    await screen.findByLabelText('Título')
    expect(screen.queryByRole('button', { name: /Excluir viagem/ })).not.toBeInTheDocument()
  })

  it('dono exclui a viagem digitando o nome: chama a função e volta para Viagens', async () => {
    const fetch = renderPage([
      role('owner'),
      {
        method: 'POST',
        path: '/functions/v1/delete-trip',
        respond: { status: 200, body: { deleted: true } },
      },
    ])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Excluir viagem…' }))
    expect(screen.getByLabelText('Nome da viagem')).toHaveFocus()

    await user.type(screen.getByLabelText('Nome da viagem'), 'Outra')
    await user.click(screen.getByRole('button', { name: 'Excluir viagem' }))
    expect(screen.getByText(/Digite o nome da viagem exatamente/)).toBeInTheDocument()
    expect(calledRoutes(fetch)).not.toContain('POST /functions/v1/delete-trip')

    await user.clear(screen.getByLabelText('Nome da viagem'))
    await user.type(screen.getByLabelText('Nome da viagem'), 'Férias')
    await user.click(screen.getByRole('button', { name: 'Excluir viagem' }))

    expect(await screen.findByText('Lista de viagens')).toBeInTheDocument()
    const call = fetch.mock.calls.find(([input]) =>
      String(input).includes('/functions/v1/delete-trip'),
    )
    const body: unknown = JSON.parse(String(call?.[1]?.body))
    expect(body).toEqual({ trip_id: TRIP_ID })
  })

  it('função responde 404 (não é mais dono): explica e fica na edição', async () => {
    renderPage([
      role('owner'),
      {
        method: 'POST',
        path: '/functions/v1/delete-trip',
        respond: { status: 404, body: { error: 'trip_not_found' } },
      },
    ])
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Excluir viagem…' }))
    await user.type(screen.getByLabelText('Nome da viagem'), 'Férias')
    await user.click(screen.getByRole('button', { name: 'Excluir viagem' }))

    expect(
      await screen.findByText('Esta viagem já não existe ou só o dono pode excluí-la.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Lista de viagens')).not.toBeInTheDocument()
  })
})
