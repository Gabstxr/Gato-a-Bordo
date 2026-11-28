import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { notifyTripsChanged } from '@/features/trips/trips-events'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { Sidebar } from './sidebar'

const PIPA = '11111111-1111-4111-8111-111111111111'
const JOAO_PESSOA = '22222222-2222-4222-8222-222222222222'
const TRIPS = [
  { id: JOAO_PESSOA, title: 'João Pessoa' },
  { id: PIPA, title: 'Pipa' },
]

function tripsRoute(body: unknown[], status = 200): FakeRoute {
  return {
    method: 'GET',
    path: '/rest/v1/trips',
    respond: {
      status,
      body,
      headers: { 'content-range': body.length ? `0-${body.length - 1}/${body.length}` : '*/0' },
    },
  }
}

function renderSidebar(
  path: string,
  auth: ReturnType<typeof fakeAuth> = fakeAuth(
    'signed-in',
    testClient(fakeFetch([tripsRoute(TRIPS)])),
  ),
) {
  const router = createMemoryRouter([{ path: '*', element: <Sidebar /> }], {
    initialEntries: [path],
  })
  render(
    <AuthContext.Provider value={auth}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return router
}

const nav = () => screen.getByRole('navigation', { name: 'Principal' })
const toggle = () => within(nav()).getByRole('button', { name: /lista de viagens/ })

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Sidebar: viagens um nível abaixo', () => {
  it('lista as viagens abaixo de "Viagens" e marca a aberta, também nas subrotas', async () => {
    renderSidebar(`/viagens/${PIPA}/financeiro`)
    const pipa = await within(nav()).findByRole('link', { name: 'Pipa' })
    expect(pipa).toHaveAttribute('href', `/viagens/${PIPA}`)
    expect(pipa).toHaveAttribute('aria-current', 'page')
    const joao = within(nav()).getByRole('link', { name: 'João Pessoa' })
    expect(joao).not.toHaveAttribute('aria-current')
    // Ordem da consulta (data de início) preservada.
    const titles = within(nav())
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(titles.indexOf('João Pessoa')).toBeLessThan(titles.indexOf('Pipa'))
    expect(titles.indexOf('Viagens')).toBeLessThan(titles.indexOf('João Pessoa'))
  })

  it('busca só id e título (sem capas)', async () => {
    const fetch = fakeFetch([tripsRoute(TRIPS)])
    renderSidebar('/viagens', fakeAuth('signed-in', testClient(fetch)))
    await within(nav()).findByRole('link', { name: 'Pipa' })
    const [input] = fetch.mock.calls[0] ?? []
    const url = new URL(input instanceof Request ? input.url : String(input))
    expect(url.searchParams.get('select')).toBe('id,title')
  })

  it('o botão abre e fecha a lista', async () => {
    const user = userEvent.setup()
    renderSidebar('/viagens')
    await within(nav()).findByRole('link', { name: 'Pipa' })
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(toggle()).toHaveAccessibleName('Ocultar lista de viagens')

    await user.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(toggle()).toHaveAccessibleName('Mostrar lista de viagens')
    expect(within(nav()).queryByRole('link', { name: 'Pipa' })).not.toBeInTheDocument()
    expect(within(nav()).getByRole('link', { name: 'Viagens' })).toBeVisible()

    await user.click(toggle())
    expect(within(nav()).getByRole('link', { name: 'Pipa' })).toBeVisible()
  })

  it('sem viagens: avisa que não há nenhuma', async () => {
    renderSidebar('/viagens', fakeAuth('signed-in', testClient(fakeFetch([tripsRoute([])]))))
    expect(await within(nav()).findByText('Nenhuma viagem ainda.')).toBeInTheDocument()
  })

  it('erro: mensagem e "Tentar de novo" refaz a busca', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      { method: 'GET', path: '/rest/v1/trips', respond: { status: 500, body: { message: 'x' } } },
    ])
    renderSidebar('/viagens', fakeAuth('signed-in', testClient(fetch)))
    expect(
      await within(nav()).findByText('Não conseguimos carregar as viagens.'),
    ).toBeInTheDocument()
    const calls = fetch.mock.calls.length
    await user.click(within(nav()).getByRole('button', { name: 'Tentar de novo' }))
    expect(fetch.mock.calls.length).toBeGreaterThan(calls)
  })

  it('recarrega quando as viagens mudam (ex.: viagem nova)', async () => {
    const fetch = fakeFetch([tripsRoute(TRIPS)])
    renderSidebar('/viagens', fakeAuth('signed-in', testClient(fetch)))
    await within(nav()).findByRole('link', { name: 'Pipa' })
    const calls = fetch.mock.calls.length
    act(() => notifyTripsChanged())
    await vi.waitFor(() => expect(fetch.mock.calls.length).toBeGreaterThan(calls))
  })

  it('sem sessão: "Viagens" fica sem submenu', () => {
    renderSidebar('/viagens', fakeAuth('unconfigured'))
    expect(within(nav()).getByRole('link', { name: 'Viagens' })).toBeInTheDocument()
    expect(within(nav()).queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('Sidebar: submenu segue a rota', () => {
  const pipaLink = () => within(nav()).queryByRole('link', { name: 'Pipa' })

  it('fora da aba Viagens começa fechado', async () => {
    renderSidebar('/conta')
    expect(await within(nav()).findByRole('button', { name: /lista de viagens/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(pipaLink()).not.toBeInTheDocument()
  })

  it('entrar numa viagem por fora da sidebar abre o submenu com ela marcada', async () => {
    const router = renderSidebar('/')
    await act(() => router.navigate(`/viagens/${PIPA}/roteiro`))
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(await within(nav()).findByRole('link', { name: 'Pipa' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('sair da aba Viagens fecha o submenu', async () => {
    const router = renderSidebar(`/viagens/${PIPA}`)
    await within(nav()).findByRole('link', { name: 'Pipa' })
    await act(() => router.navigate('/conta'))
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(pipaLink()).not.toBeInTheDocument()
  })

  it('fechado à mão, continua fechado nas subrotas da mesma viagem e reabre em outra viagem', async () => {
    const user = userEvent.setup()
    const router = renderSidebar(`/viagens/${PIPA}`)
    await within(nav()).findByRole('link', { name: 'Pipa' })
    await user.click(toggle())

    await act(() => router.navigate(`/viagens/${PIPA}/financeiro`))
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')

    await act(() => router.navigate(`/viagens/${JOAO_PESSOA}`))
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(within(nav()).getByRole('link', { name: 'João Pessoa' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('fora da aba Viagens, o botão ainda abre a lista', async () => {
    const user = userEvent.setup()
    renderSidebar('/')
    await user.click(await within(nav()).findByRole('button', { name: /lista de viagens/ }))
    expect(await within(nav()).findByRole('link', { name: 'Pipa' })).toBeVisible()
  })
})

describe('Sidebar: Conta no fim do menu', () => {
  it('Conta fica depois das viagens, numa lista própria no fim do menu', async () => {
    renderSidebar('/viagens')
    await within(nav()).findByRole('link', { name: 'Pipa' })
    const lists = within(nav()).getAllByRole('list')
    const last = lists.at(-1)
    if (!last) throw new Error('lista do fim não encontrada')
    expect(
      within(last)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Conta'])
    const labels = within(nav())
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(labels.at(-1)).toBe('Conta')
  })

  it('sem sessão, "Entrar" ocupa o lugar de Conta no fim', () => {
    renderSidebar('/', fakeAuth('signed-out'))
    const labels = within(nav())
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(labels).toEqual(['Início', 'Viagens', 'Entrar'])
  })
})
