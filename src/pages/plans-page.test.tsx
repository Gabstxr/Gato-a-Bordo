import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { PlansPage } from './plans-page'

const BASE = 'https://central.test/billing/gato-a-bordo'
const PLANS = {
  plans: [
    { code: 'mensal', name: 'Mensal', cycle: 'MONTHLY', amount_cents: 1990, features: [] },
    { code: 'anual', name: 'Plano anual', cycle: 'YEARLY', amount_cents: 9900, features: [] },
  ],
}
const FREE = { version: 0, entitlement: null, payment_url: null }

function active(overrides: Record<string, unknown> = {}, paymentUrl: string | null = null) {
  return {
    version: 1,
    entitlement: {
      plan: 'anual',
      features: [],
      cycle: 'YEARLY',
      method: 'CREDIT_CARD',
      current_period_end: '2098-01-04T03:00:00+00:00',
      access_until: '2098-01-09T03:00:00+00:00',
      cancel_at_period_end: false,
      ...overrides,
    },
    payment_url: paymentUrl,
  }
}

const ok = (body: unknown): FakeRoute['respond'] => ({ status: 200, body })

function renderPlans(
  status: unknown,
  extra: FakeRoute[] = [],
  url = '/planos',
  statusRoute: FakeRoute = { method: 'GET', path: '/status', respond: ok(status) },
) {
  const fetch = fakeFetch([
    { method: 'GET', path: '/plans', respond: ok(PLANS) },
    statusRoute,
    ...extra,
  ])
  vi.stubGlobal('fetch', fetch)
  const client = testClient()
  vi.spyOn(client.auth, 'getSession').mockResolvedValue({
    data: { session: fakeSession() },
    error: null,
  })
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', client)}>
      <MemoryRouter initialEntries={[url]}>
        <PlansPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
  return fetch
}

beforeEach(() => {
  vi.stubEnv('VITE_BILLING_URL', `${BASE}/`)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('PlansPage', () => {
  it('sem assinatura: mostra só o plano anual, com preço, regras e as duas formas de pagar', async () => {
    renderPlans(FREE)
    expect(await screen.findByRole('heading', { name: /R\$\s99(,00)? por ano/ })).toBeVisible()
    expect(screen.getByText(/renova sozinho todo ano até você cancelar/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Pagar com Pix' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Assinar com cartão' })).toBeEnabled()
    expect(screen.queryByText(/19,90/)).not.toBeInTheDocument()
  })

  it('pagar manda só o código do plano, com o login da pessoa; erro fica na tela', async () => {
    const fetch = renderPlans(FREE, [
      {
        method: 'POST',
        path: '/checkout',
        respond: { status: 409, body: { error: 'checkout_in_progress' } },
      },
    ])
    await userEvent.click(await screen.findByRole('button', { name: 'Pagar com Pix' }))
    expect(await screen.findByText(/ainda está sendo conferido/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Pagar com Pix' })).toBeEnabled()
    const init = fetch.mock.calls.at(-1)?.[1]
    expect(JSON.parse(String(init?.body))).toEqual({
      plan: 'anual',
      cycle: 'YEARLY',
      method: 'PIX',
    })
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-de-teste')
  })

  it('voltar do pagamento não libera nada: espera a confirmação e não deixa pagar de novo', async () => {
    renderPlans(FREE, [], '/planos?billing=success')
    expect(await screen.findByText(/Estamos confirmando seu pagamento/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Pagar com Pix' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conferir de novo' })).toBeEnabled()
  })

  it('confere sozinha até o pagamento aparecer, e para', async () => {
    vi.useFakeTimers()
    try {
      const status: FakeRoute = { method: 'GET', path: '/status', respond: ok(FREE) }
      const fetch = renderPlans(FREE, [], '/planos?billing=success', status)
      await act(() => vi.advanceTimersByTimeAsync(5000))
      expect(screen.getByText(/Estamos confirmando/)).toBeVisible()

      status.respond = ok(active())
      await act(() => vi.advanceTimersByTimeAsync(5000))
      expect(screen.getByText('Pagamento confirmado. Boa viagem!')).toBeVisible()
      expect(screen.getByRole('heading', { name: 'Você tem o plano anual' })).toBeVisible()

      await act(() => vi.advanceTimersByTimeAsync(5 * 60_000))
      const calls = fetch.mock.calls.length
      await act(() => vi.advanceTimersByTimeAsync(60_000))
      expect(fetch.mock.calls.length).toBe(calls)
    } finally {
      vi.useRealTimers()
    }
  })

  it('já assinante voltando de um pagamento desistido não lê "nada foi cobrado"', async () => {
    renderPlans(active(), [], '/planos?billing=canceled')
    expect(await screen.findByRole('heading', { name: 'Você tem o plano anual' })).toBeVisible()
    expect(screen.queryByText(/Nada foi cobrado/)).not.toBeInTheDocument()
  })

  it('pagamento desistido: avisa que nada foi cobrado e mostra a oferta', async () => {
    renderPlans(FREE, [], '/planos?billing=canceled')
    expect(await screen.findByText(/Nada foi cobrado/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Pagar com Pix' })).toBeEnabled()
  })

  it('assinante no cartão vê a renovação e pode cancelar', async () => {
    const fetch = renderPlans(active(), [
      { method: 'POST', path: '/cancel', respond: ok(active({ cancel_at_period_end: true })) },
    ])
    expect(
      await screen.findByText('Renova sozinho no cartão em 3 de janeiro de 2098.'),
    ).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar renovação' }))
    expect(screen.getByText(/O plano continua até 3 de janeiro de 2098/)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Sim, cancelar' }))
    await vi.waitFor(() => {
      expect(calledRoutes(fetch)).toContain('POST /billing/gato-a-bordo/cancel')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('cancelamento que falha continua no diálogo', async () => {
    renderPlans(active(), [{ method: 'POST', path: '/cancel', respond: 'network-error' }])
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar renovação' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sim, cancelar' }))
    expect(await screen.findByText(/Confira sua internet/)).toBeVisible()
  })

  it('cancelada: mostra até quando vale, sem botão de cancelar', async () => {
    renderPlans(active({ cancel_at_period_end: true, access_until: '2098-01-04T03:00:00+00:00' }))
    expect(await screen.findByText(/O plano vale até 3 de janeiro de 2098/)).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Cancelar renovação' })).not.toBeInTheDocument()
  })

  it('renovação do Pix em aberto: leva à cobrança', async () => {
    renderPlans(active({ method: 'PIX' }, 'https://sandbox.asaas.com/i/pay_1'))
    expect(await screen.findByRole('link', { name: 'Pagar a renovação' })).toHaveAttribute(
      'href',
      'https://sandbox.asaas.com/i/pay_1',
    )
  })

  it('vencida dentro da tolerância: avisa, e cancelar termina na hora', async () => {
    renderPlans(active({ current_period_end: '2020-01-04T03:00:00+00:00' }))
    expect(await screen.findByText(/A renovação está em aberto/)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar renovação' }))
    expect(screen.getByText(/o plano termina agora/)).toBeVisible()
  })

  it('acesso vencido vale como sem assinatura', async () => {
    renderPlans(active({ access_until: '2020-01-01T03:00:00+00:00' }))
    expect(await screen.findByRole('button', { name: 'Pagar com Pix' })).toBeEnabled()
  })

  it('Central fora do ar: erro com nova tentativa', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderPlans({ inesperado: true })
    expect(await screen.findByText('Não conseguimos carregar seu plano')).toBeVisible()
  })
})

describe('cobrança desligada', () => {
  it.each([
    ['', false],
    [BASE, true],
  ])('VITE_BILLING_URL "%s": rota /planos existe = %s', async (value, exists) => {
    vi.stubEnv('VITE_BILLING_URL', value)
    vi.resetModules()
    const { routes } = await import('@/app/router')
    expect(JSON.stringify(routes).includes('"planos"')).toBe(exists)
  })
})
