import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import { fakeAuth, testClient } from '@/test/fake-auth'
import { fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { HomeDashboard } from './home-dashboard'

// 29/11/2026, 21h (hora local): "Boa noite".
const NOW = new Date(2026, 10, 29, 21, 0)

function tripRow(startDate: string) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Férias',
    destination: 'Lisboa',
    start_date: startDate,
    end_date: '2026-12-20',
    currency: 'BRL',
    budget_cents: null,
    cover_path: null,
    cover_url: null,
    cover_credit_name: null,
    cover_credit_url: null,
    created_by: '00000000-0000-4000-8000-000000000001',
    created_at: '2026-11-19T10:00:00Z',
    updated_at: '2026-11-19T10:00:00Z',
  }
}

function renderDashboard({ trips, name }: { trips: unknown[]; name: string | null }) {
  const routes: FakeRoute[] = [
    {
      method: 'GET',
      path: '/rest/v1/trips',
      respond: {
        status: 200,
        body: trips,
        headers: {
          'content-range': trips.length
            ? `0-${String(trips.length - 1)}/${String(trips.length)}`
            : '*/0',
        },
      },
    },
    {
      method: 'GET',
      path: '/rest/v1/profiles',
      respond: { status: 200, body: name === null ? null : { display_name: name } },
    },
  ]
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fakeFetch(routes)))}>
      <MemoryRouter>
        <HomeDashboard now={NOW} />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('HomeDashboard', () => {
  it('saúda pelo primeiro nome do perfil', async () => {
    renderDashboard({ trips: [], name: 'Ana Souza' })
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Boa noite, Ana.' }),
    ).toBeInTheDocument()
  })

  it('sem perfil, só a saudação', async () => {
    renderDashboard({ trips: [], name: null })
    expect(screen.getByRole('heading', { level: 1, name: 'Boa noite.' })).toBeInTheDocument()
    expect(await screen.findByText('Nenhuma viagem marcada por enquanto')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Boa noite.' })).toBeInTheDocument()
  })

  it('próxima viagem: título com os dias que faltam', async () => {
    renderDashboard({ trips: [tripRow('2026-12-11')], name: 'Ana' })
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Faltam 12 dias para Lisboa' }),
    ).toBeInTheDocument()
  })

  it('logado, sem atalhos para a pré-visualização de exemplo', async () => {
    renderDashboard({ trips: [], name: 'Ana' })
    await screen.findByText('Nenhuma viagem marcada por enquanto')
    expect(screen.queryByText(/pré-visualização/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /exemplo/i })).not.toBeInTheDocument()
  })
})
