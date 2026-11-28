import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { NOTICE_DURATION_MS } from '@/hooks/use-transient-notice'
import { fakeSession, testClient } from '@/test/fake-auth'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'

import { TripHouseholds } from './trip-households'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ANA = fakeSession().user.id
const BETO = '00000000-0000-4000-8000-0000000000b2'
const CAIO = '00000000-0000-4000-8000-0000000000c3'
const COUPLE = '22222222-2222-4222-8222-222222222222'
const FAMILY = '33333333-3333-4333-8333-333333333333'
const PATH = { members: '/rest/v1/trip_members', households: '/rest/v1/trip_households' }

type Role = 'owner' | 'editor' | 'viewer'

function member(
  userId: string,
  name: string,
  role: Role,
  joined: string,
  household: string | null,
) {
  return {
    user_id: userId,
    role,
    joined_at: `2026-11-0${joined}T00:00:00Z`,
    household_id: household,
    profiles: { display_name: name },
  }
}

/** Eu sou Ana; Ana e Beto formam o "Casal AB"; Caio está na "Família C" (se houver). */
function routes({
  myRole = 'owner',
  caioHousehold = null,
  solo = false,
  coupleName = 'Casal AB',
}: {
  myRole?: Role
  caioHousehold?: string | null
  solo?: boolean
  coupleName?: string | null
} = {}): FakeRoute[] {
  const members = solo
    ? [member(ANA, 'Ana', myRole, '1', null)]
    : [
        member(ANA, 'Ana', myRole, '1', COUPLE),
        member(BETO, 'Beto', 'editor', '2', COUPLE),
        member(CAIO, 'Caio', 'editor', '3', caioHousehold),
      ]
  const households = [
    { id: COUPLE, name: coupleName, kind: 'couple' },
    ...(caioHousehold === FAMILY ? [{ id: FAMILY, name: 'Família C', kind: 'family' }] : []),
  ]
  return [
    { method: 'GET', path: PATH.members, respond: { status: 200, body: members } },
    {
      method: 'GET',
      path: PATH.households,
      respond: { status: 200, body: solo ? [] : households },
    },
  ]
}

function renderHouseholds(fetch: typeof globalThis.fetch) {
  const view = render(<TripHouseholds client={testClient(fetch)} userId={ANA} tripId={TRIP_ID} />)
  return view
}

function bodyOf(fetch: ReturnType<typeof fakeFetch>, method: string, path: string): unknown {
  const index = calledRoutes(fetch).indexOf(`${method} ${path}`)
  return JSON.parse(String(fetch.mock.calls[index]?.[1]?.body))
}

const groupRow = (name: string) => screen.findByRole('button', { name: new RegExp(`^${name}`) })
const panel = (name: string) => screen.getByRole('dialog', { name })

async function openGroup(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await groupRow(name))
  return panel(name)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TripHouseholds: lista única', () => {
  it('cada grupo mostra o nome, o tipo e as pessoas', async () => {
    renderHouseholds(fakeFetch(routes()))
    const list = await screen.findByRole('list', { name: 'Casais e famílias' })
    const row = within(list).getByRole('button', { name: /Casal AB/ })
    expect(row).toHaveTextContent('Casal AB')
    expect(row).toHaveTextContent('Casal: Ana, Beto')
    expect(screen.queryByRole('list', { name: 'Grupo de cada pessoa' })).not.toBeInTheDocument()
  })

  it('leitor só vê os grupos, sem abrir nem criar', async () => {
    renderHouseholds(fakeFetch(routes({ myRole: 'viewer' })))
    const list = await screen.findByRole('list', { name: 'Casais e famílias' })
    // Ordem por papel (dono, editor, leitor): aqui Ana é leitora.
    expect(list).toHaveTextContent('Casal: Beto, Ana')
    expect(within(list).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Criar casal/família' })).not.toBeInTheDocument()
  })

  it('editor também gerencia os grupos', async () => {
    renderHouseholds(fakeFetch(routes({ myRole: 'editor' })))
    expect(await groupRow('Casal AB')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Criar casal/família' })).toBeInTheDocument()
  })

  it('explica que o grupo com despesa conjunta fica com a composição travada', async () => {
    renderHouseholds(fakeFetch(routes()))
    expect(await screen.findByText(/conta conjunta fica travado/)).toBeInTheDocument()
  })

  it('viagem de uma pessoa só não mostra a seção', async () => {
    const fetch = fakeFetch(routes({ solo: true }))
    const view = renderHouseholds(fetch)
    await waitFor(() => {
      expect(calledRoutes(fetch)).toContain('GET /rest/v1/trip_households')
    })
    await waitFor(() => {
      expect(view.container).toBeEmptyDOMElement()
    })
  })

  it('carregando e erro com "Tentar de novo"', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      routes()[0]!,
      { method: 'GET', path: PATH.households, respond: { status: 500, body: { message: 'x' } } },
    ])
    renderHouseholds(fetch)
    expect(screen.getByText('Carregando casais e famílias…')).toBeInTheDocument()
    expect(
      await screen.findByText('Não conseguimos carregar casais e famílias'),
    ).toBeInTheDocument()
    const before = calledRoutes(fetch).length
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => {
      expect(calledRoutes(fetch).length).toBeGreaterThan(before)
    })
  })
})

describe('TripHouseholds: criar grupo', () => {
  it('cria com nome e tipo e anuncia', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'POST', path: PATH.households, respond: { status: 201, body: [{ id: 'h2' }] } },
    ])
    renderHouseholds(fetch)

    await user.type(
      await screen.findByLabelText('Nome do novo casal/família (opcional)'),
      'Família Souza',
    )
    await user.selectOptions(screen.getByLabelText('Tipo'), 'family')
    await user.click(screen.getByRole('button', { name: 'Criar casal/família' }))

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Casal/família criado.')
    })
    expect(bodyOf(fetch, 'POST', PATH.households)).toEqual({
      trip_id: TRIP_ID,
      name: 'Família Souza',
      kind: 'family',
    })
  })

  it('o aviso some depois de alguns segundos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      renderHouseholds(
        fakeFetch([
          ...routes(),
          { method: 'POST', path: PATH.households, respond: { status: 201, body: [{ id: 'h2' }] } },
        ]),
      )
      await user.type(await screen.findByLabelText('Nome do novo casal/família (opcional)'), 'Um')
      await user.click(screen.getByRole('button', { name: 'Criar casal/família' }))
      const status = screen.getByRole('status')
      await waitFor(() => {
        expect(status).toHaveTextContent('Casal/família criado.')
      })
      await act(async () => {
        await vi.advanceTimersByTimeAsync(NOTICE_DURATION_MS + 100)
      })
      expect(status).toBeEmptyDOMElement()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('TripHouseholds: modal do grupo', () => {
  it('abre com as pessoas marcadas e diz em que grupo está quem é de outro', async () => {
    const user = userEvent.setup()
    renderHouseholds(fakeFetch(routes({ caioHousehold: FAMILY })))
    const dialog = await openGroup(user, 'Casal AB')

    expect(within(dialog).getByText('Casal')).toBeInTheDocument()
    expect(within(dialog).getByRole('checkbox', { name: /Ana/ })).toBeChecked()
    expect(within(dialog).getByRole('checkbox', { name: /Beto/ })).toBeChecked()
    const caio = within(dialog).getByRole('checkbox', { name: /Caio/ })
    expect(caio).not.toBeChecked()
    expect(caio).toHaveAccessibleDescription('Hoje em Família C; marcar muda para este.')
  })

  it('marcar inclui a pessoa no grupo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.members, respond: { status: 200, body: [{ user_id: CAIO }] } },
    ])
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    await user.click(within(dialog).getByRole('checkbox', { name: /Caio/ }))
    await waitFor(() => {
      expect(bodyOf(fetch, 'PATCH', PATH.members)).toEqual({ household_id: COUPLE })
    })
  })

  it('desmarcar tira a pessoa do grupo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.members, respond: { status: 200, body: [{ user_id: BETO }] } },
    ])
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    await user.click(within(dialog).getByRole('checkbox', { name: /Beto/ }))
    await waitFor(() => {
      expect(bodyOf(fetch, 'PATCH', PATH.members)).toEqual({ household_id: null })
    })
  })

  it('casal cheio: mostra household_full dentro do modal e desfaz a marcação', async () => {
    const user = userEvent.setup()
    renderHouseholds(
      fakeFetch([
        ...routes(),
        {
          method: 'PATCH',
          path: PATH.members,
          respond: { status: 400, body: { message: 'household_full', code: 'P0001' } },
        },
      ]),
    )
    const dialog = await openGroup(user, 'Casal AB')
    const caio = within(dialog).getByRole('checkbox', { name: /Caio/ })
    await user.click(caio)
    expect(await within(dialog).findByText(/Este casal já tem duas pessoas/)).toBeInTheDocument()
    expect(caio).not.toBeChecked()
  })

  it('composição travada: household_has_joint_expenses em pt-BR', async () => {
    const user = userEvent.setup()
    renderHouseholds(
      fakeFetch([
        ...routes(),
        {
          method: 'PATCH',
          path: PATH.members,
          respond: {
            status: 400,
            body: { code: 'P0001', message: 'household_has_joint_expenses' },
          },
        },
      ]),
    )
    const dialog = await openGroup(user, 'Casal AB')
    await user.click(within(dialog).getByRole('checkbox', { name: /Caio/ }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/não pode mudar/)
  })

  it('mantém a marcação enquanto os dados recarregam', async () => {
    const user = userEvent.setup()
    const inner = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.members, respond: { status: 200, body: [{ user_id: CAIO }] } },
    ])
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let patched = false
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input instanceof Request ? input.url : input)
      if (init?.method === 'PATCH') patched = true
      else if (patched && url.includes(PATH.households)) await gate
      return inner(input, init)
    })
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    const caio = within(dialog).getByRole('checkbox', { name: /Caio/ })
    await user.click(caio)
    await waitFor(() => {
      expect(inner.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true)
    })
    // A recarga está parada no portão: a caixa não pode voltar a ficar desmarcada.
    expect(caio).toBeChecked()
    expect(await groupRow('Casal AB')).toHaveTextContent('Casal: Ana, Beto, Caio')
    release()
  })

  it('renomeia o grupo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.households, respond: { status: 200, body: [{ id: COUPLE }] } },
    ])
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    const name = within(dialog).getByLabelText('Nome do casal/família (opcional)')
    expect(name).toHaveValue('Casal AB')
    await user.clear(name)
    await user.type(name, 'Ana e Beto')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar nome' }))
    await waitFor(() => {
      expect(bodyOf(fetch, 'PATCH', PATH.households)).toEqual({ name: 'Ana e Beto' })
    })
  })

  it('apaga depois de confirmar, fecha o modal e o foco não se perde', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'DELETE', path: PATH.households, respond: { status: 200, body: [{ id: COUPLE }] } },
    ])
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    await user.click(within(dialog).getByRole('button', { name: 'Apagar casal/família' }))
    const confirm = screen.getByRole('dialog', { name: 'Apagar este casal/família?' })
    await user.click(within(confirm).getByRole('button', { name: 'Apagar casal/família' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(calledRoutes(fetch)).toContain('DELETE /rest/v1/trip_households')
    expect(document.activeElement).not.toBe(document.body)
  })

  it('"Fechar" e Esc fecham o modal e o foco volta ao grupo', async () => {
    const user = userEvent.setup()
    renderHouseholds(fakeFetch(routes()))
    const dialog = await openGroup(user, 'Casal AB')
    expect(within(dialog).getByRole('button', { name: 'Fechar' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await groupRow('Casal AB')).toHaveFocus()

    await openGroup(user, 'Casal AB')
    // jsdom não traduz a tecla Esc em `cancel`; disparamos o evento que o navegador emite.
    fireEvent(panel('Casal AB'), new Event('cancel', { cancelable: true }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('TripHouseholds: grupo sem nome', () => {
  it('aparece com os nomes das pessoas, na lista e no modal', async () => {
    const user = userEvent.setup()
    renderHouseholds(fakeFetch(routes({ coupleName: null })))
    const row = await groupRow('Ana e Beto')
    expect(row).toHaveTextContent('Casal: Ana, Beto')
    await user.click(row)
    const dialog = panel('Ana e Beto')
    expect(within(dialog).getByLabelText('Nome do casal/família (opcional)')).toHaveValue('')
    expect(
      within(dialog).getByLabelText('Nome do casal/família (opcional)'),
    ).toHaveAccessibleDescription('Sem nome, aparecem os nomes das pessoas.')
  })

  it('cria sem nome e já abre o modal do grupo novo para escolher as pessoas', async () => {
    const user = userEvent.setup()
    const NEW = '44444444-4444-4444-8444-444444444444'
    let created = false
    const before = fakeFetch([
      ...routes(),
      { method: 'POST', path: PATH.households, respond: { status: 201, body: [{ id: NEW }] } },
    ])
    const after = fakeFetch([
      routes()[0]!,
      {
        method: 'GET',
        path: PATH.households,
        respond: {
          status: 200,
          body: [
            { id: COUPLE, name: 'Casal AB', kind: 'couple' },
            { id: NEW, name: null, kind: 'family' },
          ],
        },
      },
    ])
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        created = true
        return before(input, init)
      }
      return created ? after(input, init) : before(input, init)
    })
    renderHouseholds(fetch)

    await user.selectOptions(await screen.findByLabelText('Tipo'), 'family')
    const submit = screen.getByRole('button', { name: 'Criar casal/família' })
    expect(submit).toBeEnabled()
    await user.click(submit)

    const dialog = await screen.findByRole('dialog', { name: 'Família sem pessoas' })
    expect(within(dialog).getAllByRole('checkbox')).toHaveLength(3)
    expect(bodyOf(before, 'POST', PATH.households)).toEqual({
      trip_id: TRIP_ID,
      name: null,
      kind: 'family',
    })
  })

  it('apagar o nome tira o nome do grupo', async () => {
    const user = userEvent.setup()
    const fetch = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.households, respond: { status: 200, body: [{ id: COUPLE }] } },
    ])
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    await user.clear(within(dialog).getByLabelText('Nome do casal/família (opcional)'))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar nome' }))
    await waitFor(() => {
      expect(bodyOf(fetch, 'PATCH', PATH.households)).toEqual({ name: null })
    })
  })
})

describe('TripHouseholds: acessibilidade do modal', () => {
  it('Esc no "Apagar este casal/família?" fecha só a confirmação; o modal fica e o foco volta', async () => {
    const user = userEvent.setup()
    renderHouseholds(fakeFetch(routes()))
    const dialog = await openGroup(user, 'Casal AB')
    const remove = within(dialog).getByRole('button', { name: 'Apagar casal/família' })
    await user.click(remove)
    const confirm = screen.getByRole('dialog', { name: 'Apagar este casal/família?' })
    fireEvent(confirm, new Event('cancel', { cancelable: true }))
    expect(
      screen.queryByRole('dialog', { name: 'Apagar este casal/família?' }),
    ).not.toBeInTheDocument()
    expect(panel('Casal AB')).toBeInTheDocument()
    expect(remove).toHaveFocus()
  })

  it('o aviso de sucesso aparece dentro do modal aberto', async () => {
    const user = userEvent.setup()
    renderHouseholds(
      fakeFetch([
        ...routes(),
        {
          method: 'PATCH',
          path: PATH.members,
          respond: { status: 200, body: [{ user_id: CAIO }] },
        },
      ]),
    )
    const dialog = await openGroup(user, 'Casal AB')
    await user.click(within(dialog).getByRole('checkbox', { name: /Caio/ }))
    await waitFor(() => {
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        'Casal/família da pessoa atualizado.',
      )
    })
  })

  it('a caixa marcada mantém o foco durante a escrita (aria-disabled, não disabled)', async () => {
    const user = userEvent.setup()
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const inner = fakeFetch([
      ...routes(),
      { method: 'PATCH', path: PATH.members, respond: { status: 200, body: [{ user_id: CAIO }] } },
    ])
    const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PATCH') await gate
      return inner(input, init)
    })
    renderHouseholds(fetch)
    const dialog = await openGroup(user, 'Casal AB')
    const caio = within(dialog).getByRole('checkbox', { name: /Caio/ })
    await user.click(caio)
    expect(caio).toHaveAttribute('aria-disabled', 'true')
    expect(caio).not.toBeDisabled()
    expect(caio).toHaveFocus()
    release()
  })
})
