import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { MemberRole } from '@/features/members/roles'
import type { Trip } from '@/features/trips/types'
import { TripJournalPage } from '@/pages/trip-journal-page'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { scriptedFetch, type ScriptedCall, type ScriptedReply } from '@/test/fake-scripted-fetch'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ME = fakeSession().user.id
const OTHER = '00000000-0000-4000-8000-000000000002'
const REST = '/rest/v1/journal_entries'
const OBJECTS = '/storage/v1/object/trip-journal'

const TRIP: Trip = {
  id: TRIP_ID,
  title: 'Lisboa',
  destination: 'Lisboa',
  startDate: '2026-11-16',
  endDate: '2026-11-18',
  currency: 'BRL',
  budgetCents: null,
}

function row(overrides: Record<string, unknown> & { id: string }) {
  return {
    trip_id: TRIP_ID,
    day: '2026-11-16',
    title: null,
    body: 'Texto curto.',
    photo_paths: [] as string[],
    created_by: ME,
    created_at: '2026-11-16T10:00:00Z',
    ...overrides,
  }
}

const LONG_BODY = `${'Caminhamos pela cidade inteira. '.repeat(25)}\nFim.`
const PHOTO_A = `${TRIP_ID}/e2/aaaaaaaa-0000-4000-8000-000000000001.jpg`
const PHOTO_B = `${TRIP_ID}/e2/aaaaaaaa-0000-4000-8000-000000000002.png`

const ENTRIES = [
  row({ id: 'e1', day: '2026-11-16', title: 'Chegada', body: 'Linha 1\nLinha 2' }),
  row({
    id: 'e2',
    day: '2026-11-17',
    title: 'Alfama',
    body: 'Subimos até o mirante.',
    created_by: OTHER,
    photo_paths: [PHOTO_A, PHOTO_B],
    created_at: '2026-11-17T10:00:00Z',
  }),
  row({
    id: 'e3',
    day: '2026-11-17',
    title: null,
    body: LONG_BODY,
    created_at: '2026-11-17T20:00:00Z',
  }),
  row({
    id: 'e4',
    day: '2026-11-17',
    title: 'Cedo',
    body: 'Café.',
    created_at: '2026-11-17T07:00:00Z',
  }),
]

interface Options {
  role?: MemberRole
  entries?: unknown[]
  onList?: ScriptedReply
  extra?: (call: ScriptedCall) => ScriptedReply
}

function backend({ role = 'editor', entries = ENTRIES, onList, extra }: Options = {}) {
  let listCalls = 0
  return scriptedFetch((call): ScriptedReply => {
    const custom = extra?.(call)
    if (custom) return custom
    if (call.method === 'GET' && call.path === REST) {
      listCalls += 1
      return onList && listCalls === 1 ? onList : { status: 200, body: entries }
    }
    if (call.method === 'GET' && call.path === '/rest/v1/trip_members') {
      return {
        status: 200,
        body: [
          {
            user_id: ME,
            role,
            joined_at: '2026-11-01T00:00:00Z',
            profiles: { display_name: 'Eu Mesma' },
          },
          {
            user_id: OTHER,
            role: 'owner',
            joined_at: '2026-11-01T00:00:00Z',
            profiles: { display_name: 'Beto' },
          },
        ],
      }
    }
    if (call.method === 'POST' && call.path === `/storage/v1/object/sign/trip-journal`) {
      const paths = (call.json as { paths: string[] }).paths
      return {
        status: 200,
        body: paths.map((path) => ({
          error: null,
          path,
          signedURL: `/object/sign/trip-journal/${path}?token=t`,
        })),
      }
    }
    if (call.method === 'POST' && call.path === '/storage/v1/object/list/trip-journal') {
      return { status: 200, body: [{ name: 'f1.jpg' }] }
    }
    if (call.method === 'DELETE' && (call.path === REST || call.path === OBJECTS)) {
      return { status: 200, body: call.path === REST ? [{ id: 'e1' }] : [] }
    }
    return undefined
  })
}

function renderPage(fetch: typeof globalThis.fetch) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip: TRIP, isExample: false }} />,
        children: [
          { path: 'diario', element: <TripJournalPage /> },
          { path: 'diario/nova', element: <p>Nova memória</p> },
          { path: 'diario/:entryId', element: <p>Editar memória</p> },
        ],
      },
    ],
    { initialEntries: [`/viagens/${TRIP_ID}/diario`] },
  )
  render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { router }
}

async function card(name: RegExp | string): Promise<HTMLElement> {
  return screen.findByRole('article', { name })
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Diário: lista', () => {
  it('mostra o carregando e depois os dias do mais recente ao mais antigo, com "Dia N"', async () => {
    renderPage(backend().fetch)
    expect(screen.getByText('Carregando o diário…')).toBeInTheDocument()

    await screen.findByRole('heading', { level: 3, name: /Dia 2/ })
    const days = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(days).toEqual(['Dia 2 · ter., 17 de nov.', 'Dia 1 · seg., 16 de nov.'])
  })

  it('dentro do dia, as entradas seguem a ordem em que foram escritas', async () => {
    renderPage(backend().fetch)
    const section = await screen.findByRole('region', { name: /Dia 2/ })
    const titles = within(section)
      .getAllByRole('article')
      .map((article) => article.getAttribute('aria-label'))
    expect(titles).toEqual(['Entrada Cedo', 'Entrada Alfama', 'Entrada de Eu Mesma'])
  })

  it('mostra título em serifa, autor e o texto com quebras de linha preservadas', async () => {
    renderPage(backend().fetch)
    const chegada = await card('Entrada Chegada')
    expect(within(chegada).getByRole('heading', { level: 4, name: 'Chegada' })).toBeInTheDocument()
    expect(within(chegada).getByText('Eu Mesma')).toBeInTheDocument()
    const body = within(chegada).getByText(/Linha 1/)
    expect(body).toHaveClass('whitespace-pre-line')
    expect(body.textContent).toBe('Linha 1\nLinha 2')

    const alfama = await card('Entrada Alfama')
    expect(within(alfama).getByText('Beto')).toBeInTheDocument()
  })

  it('entrada sem título não tem cabeçalho', async () => {
    renderPage(backend().fetch)
    const untitled = await card('Entrada de Eu Mesma')
    expect(within(untitled).queryByRole('heading')).not.toBeInTheDocument()
  })

  it('texto longo fica recolhido com "Continuar lendo" e expande (aria-expanded)', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    const untitled = await card('Entrada de Eu Mesma')
    const toggle = within(untitled).getByRole('button', { name: /Continuar lendo/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(untitled).getByText(/Caminhamos/)).toHaveClass('line-clamp-6')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('Recolher')
    expect(within(untitled).getByText(/Caminhamos/)).not.toHaveClass('line-clamp-6')
  })

  it('texto curto não tem "Continuar lendo"', async () => {
    renderPage(backend().fetch)
    const chegada = await card('Entrada Chegada')
    expect(within(chegada).queryByRole('button', { name: /Continuar lendo/ })).toBeNull()
  })

  it('filtro "Só as minhas" esconde as entradas dos outros, e "De todos" volta', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    await card('Entrada Alfama')
    expect(screen.getByRole('button', { name: 'De todos' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Só as minhas' }))
    expect(screen.queryByRole('article', { name: 'Entrada Alfama' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Entrada Chegada' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'De todos' }))
    expect(screen.getByRole('article', { name: 'Entrada Alfama' })).toBeInTheDocument()
  })

  it('"Só as minhas" sem nenhuma entrada minha oferece voltar a todos', async () => {
    const user = userEvent.setup()
    renderPage(backend({ entries: [ENTRIES[1]] }).fetch)
    await card('Entrada Alfama')
    await user.click(screen.getByRole('button', { name: 'Só as minhas' }))
    expect(screen.getByText(/Você ainda não escreveu nada/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostrar de todos' }))
    expect(screen.getByRole('article', { name: 'Entrada Alfama' })).toBeInTheDocument()
  })

  it('só mostra 10 dias por vez, com "Ver dias anteriores"', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 12 }, (_, index) =>
      row({ id: `d${String(index)}`, day: `2026-11-${String(index + 1).padStart(2, '0')}` }),
    )
    renderPage(backend({ entries: many }).fetch)
    await screen.findByRole('heading', { level: 3, name: /12 de nov/ })
    expect(screen.getAllByRole('article')).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: /Ver dias anteriores/ }))
    expect(screen.getAllByRole('article')).toHaveLength(12)
    expect(screen.queryByRole('button', { name: /Ver dias anteriores/ })).toBeNull()
  })
})

describe('Diário: estados', () => {
  it('vazio: convida a escrever a primeira memória', async () => {
    renderPage(backend({ entries: [] }).fetch)
    expect(
      await screen.findByRole('heading', { level: 3, name: 'O caderno está em branco' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Escrever a primeira memória/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/nova`,
    )
  })

  it('erro: mostra a mensagem e "Tentar de novo" recarrega', async () => {
    const user = userEvent.setup()
    renderPage(backend({ onList: { status: 500, body: { message: 'x' } } }).fetch)
    expect(await screen.findByText('Não foi possível carregar o diário')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await card('Entrada Chegada')).toBeInTheDocument()
  })

  it('aviso de fotos que não subiram vem do formulário e pode ser dispensado', async () => {
    const user = userEvent.setup()
    const api = backend()
    const router = createMemoryRouter(
      [
        {
          path: 'viagens/:tripId',
          element: <Outlet context={{ trip: TRIP, isExample: false }} />,
          children: [{ path: 'diario', element: <TripJournalPage /> }],
        },
      ],
      {
        initialEntries: [
          {
            pathname: `/viagens/${TRIP_ID}/diario`,
            state: { journalWarning: 'A foto x.jpg não subiu.' },
          },
        ],
      },
    )
    render(
      <AuthContext.Provider value={fakeAuth('signed-in', testClient(api.fetch))}>
        <RouterProvider router={router} />
      </AuthContext.Provider>,
    )
    expect(await screen.findByText('A foto x.jpg não subiu.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByText('A foto x.jpg não subiu.')).not.toBeInTheDocument()
  })
})

describe('Diário: permissões', () => {
  it('leitor (viewer) escreve, edita e apaga só as próprias entradas', async () => {
    renderPage(backend({ role: 'viewer' }).fetch)
    expect(await screen.findByRole('link', { name: /Escrever uma memória/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/nova`,
    )

    const mine = await card('Entrada Chegada')
    expect(within(mine).getByRole('link', { name: /Editar/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/e1`,
    )
    expect(within(mine).getByRole('button', { name: /Apagar/ })).toBeInTheDocument()

    const theirs = await card('Entrada Alfama')
    expect(within(theirs).queryByRole('link', { name: /Editar/ })).toBeNull()
    expect(within(theirs).queryByRole('button', { name: /Apagar/ })).toBeNull()
  })

  it('dono apaga a entrada de outra pessoa, mas não a edita', async () => {
    renderPage(backend({ role: 'owner' }).fetch)
    const theirs = await card('Entrada Alfama')
    expect(within(theirs).queryByRole('link', { name: /Editar/ })).toBeNull()
    expect(within(theirs).getByRole('button', { name: /Apagar/ })).toBeInTheDocument()
  })

  it('editor também não edita nem apaga a entrada de outro', async () => {
    renderPage(backend({ role: 'editor' }).fetch)
    const theirs = await card('Entrada Alfama')
    expect(within(theirs).queryByRole('link', { name: /Editar/ })).toBeNull()
    expect(within(theirs).queryByRole('button', { name: /Apagar/ })).toBeNull()
  })

  it('quem não aparece como membro lê, mas não vê "Escrever"', async () => {
    const api = scriptedFetch((call): ScriptedReply => {
      if (call.path === REST) return { status: 200, body: ENTRIES }
      if (call.path === '/rest/v1/trip_members') return { status: 200, body: [] }
      if (call.path === '/storage/v1/object/sign/trip-journal') return { status: 200, body: [] }
      return undefined
    })
    renderPage(api.fetch)
    await card('Entrada Chegada')
    expect(screen.queryByRole('link', { name: /Escrever/ })).toBeNull()
  })
})

describe('Diário: apagar', () => {
  it('pede confirmação, lista a pasta, apaga a linha, remove os arquivos e recarrega', async () => {
    const user = userEvent.setup()
    const api = backend()
    renderPage(api.fetch)
    const mine = await card('Entrada Chegada')
    await user.click(within(mine).getByRole('button', { name: /Apagar/ }))

    const dialog = screen.getByRole('dialog', { name: 'Apagar esta entrada?' })
    expect(api.routes().some((route) => route.startsWith('DELETE'))).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    const routes = api.routes()
    const list = routes.indexOf('POST /storage/v1/object/list/trip-journal')
    const del = routes.indexOf(`DELETE ${REST}`)
    const remove = routes.indexOf(`DELETE ${OBJECTS}`)
    expect(list).toBeGreaterThan(-1)
    expect(del).toBeGreaterThan(list)
    expect(remove).toBeGreaterThan(del)
    expect(api.calls[remove]?.json).toEqual({ prefixes: [`${TRIP_ID}/e1/f1.jpg`] })
    expect(routes.filter((route) => route === `GET ${REST}`).length).toBeGreaterThan(1)
  })

  it('cancelar não apaga nada', async () => {
    const user = userEvent.setup()
    const api = backend()
    renderPage(api.fetch)
    const mine = await card('Entrada Chegada')
    await user.click(within(mine).getByRole('button', { name: /Apagar/ }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(api.routes().some((route) => route.startsWith('DELETE'))).toBe(false)
  })

  it('falha ao apagar a linha aparece no diálogo; falha na limpeza dos arquivos não aparece', async () => {
    const user = userEvent.setup()
    const failing = backend({
      extra: (call) =>
        call.method === 'DELETE' && call.path === REST
          ? { status: 403, body: { code: '42501', message: 'denied' } }
          : undefined,
    })
    renderPage(failing.fetch)
    await user.click(within(await card('Entrada Chegada')).getByRole('button', { name: /Apagar/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    expect(await screen.findByText(/não tem permissão/)).toBeInTheDocument()
    expect(failing.routes()).not.toContain(`DELETE ${OBJECTS}`)
  })

  it('falha só na limpeza do Storage: o diálogo fecha sem erro', async () => {
    const user = userEvent.setup()
    const api = backend({
      extra: (call) =>
        call.method === 'DELETE' && call.path === OBJECTS
          ? { status: 500, body: { message: 'x' } }
          : undefined,
    })
    renderPage(api.fetch)
    await user.click(within(await card('Entrada Chegada')).getByRole('button', { name: /Apagar/ }))
    await user.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.queryByText(/não foi possível/i)).not.toBeInTheDocument()
  })
})

describe('Diário: fotos', () => {
  it('assina as fotos visíveis em lote e mostra miniaturas com lazy loading e alt descritivo', async () => {
    const api = backend()
    renderPage(api.fetch)
    const alfama = await card('Entrada Alfama')
    const first = await within(alfama).findByAltText('Foto 1 de 2 da entrada Alfama')
    expect(first).toHaveAttribute('loading', 'lazy')
    expect(first.getAttribute('src')).toContain(`/object/sign/trip-journal/${PHOTO_A}`)
    expect(within(alfama).getByAltText('Foto 2 de 2 da entrada Alfama')).toBeInTheDocument()

    const signCalls = api.calls.filter(
      (call) => call.path === '/storage/v1/object/sign/trip-journal',
    )
    expect(signCalls).toHaveLength(1)
    expect(signCalls[0]?.json).toMatchObject({ paths: [PHOTO_A, PHOTO_B] })
  })

  it('foto que não pôde ser assinada mostra "Foto indisponível"', async () => {
    const api = backend({
      extra: (call) =>
        call.path === '/storage/v1/object/sign/trip-journal'
          ? {
              status: 200,
              body: [
                { error: 'x', path: PHOTO_A, signedURL: null },
                {
                  error: null,
                  path: PHOTO_B,
                  signedURL: `/object/sign/trip-journal/${PHOTO_B}?t=1`,
                },
              ],
            }
          : undefined,
    })
    renderPage(api.fetch)
    const alfama = await card('Entrada Alfama')
    expect(await within(alfama).findByText('Foto indisponível')).toBeInTheDocument()
    expect(await within(alfama).findByAltText('Foto 2 de 2 da entrada Alfama')).toBeInTheDocument()
  })

  it('abre a foto grande num dialog, troca de foto, fecha com Esc e devolve o foco', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    const alfama = await card('Entrada Alfama')
    const thumb = await within(alfama).findByAltText('Foto 1 de 2 da entrada Alfama')
    const thumbButton = thumb.closest('button')
    if (!thumbButton) throw new Error('miniatura sem botão')

    await user.click(thumbButton)
    const dialog = screen.getByRole('dialog')
    const big = within(dialog).getByAltText('Foto 1 de 2 da entrada Alfama')
    expect(big.getAttribute('src')).toContain(PHOTO_A)

    await user.click(within(dialog).getByRole('button', { name: /Próxima foto/ }))
    expect(within(dialog).getByAltText('Foto 2 de 2 da entrada Alfama')).toBeInTheDocument()

    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(thumbButton).toHaveFocus()
  })
})

describe('Diário: mosaico de fotos', () => {
  const photoPaths = (count: number) =>
    Array.from(
      { length: count },
      (_, i) => `${TRIP_ID}/m1/aaaaaaaa-0000-4000-8000-00000000010${String(i)}.jpg`,
    )
  const mosaicEntry = (count: number) =>
    row({ id: 'm1', day: '2026-11-17', title: 'Mosaico', photo_paths: photoPaths(count) })

  it('3 fotos: a primeira ocupa a largura toda (1+2)', async () => {
    renderPage(backend({ entries: [mosaicEntry(3)] }).fetch)
    const entry = await card('Entrada Mosaico')
    const first = await within(entry).findByAltText('Foto 1 de 3 da entrada Mosaico')
    expect(first.closest('li')).toHaveClass('col-span-2')
    expect(
      within(entry).getByAltText('Foto 2 de 3 da entrada Mosaico').closest('li'),
    ).not.toHaveClass('col-span-2')
    expect(within(entry).getByAltText('Foto 3 de 3 da entrada Mosaico')).toBeInTheDocument()
  })

  it('6 fotos: 4 miniaturas, "mais 2 fotos" e a galeria chega à sexta', async () => {
    const user = userEvent.setup()
    renderPage(backend({ entries: [mosaicEntry(6)] }).fetch)
    const entry = await card('Entrada Mosaico')
    const fourth = await within(entry).findByAltText('Foto 4 de 6 da entrada Mosaico')
    expect(within(entry).queryByAltText('Foto 5 de 6 da entrada Mosaico')).toBeNull()
    const button = fourth.closest('button')
    if (!button) throw new Error('miniatura sem botão')
    expect(button).toHaveTextContent('mais 2 fotos na galeria')

    await user.click(button)
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /Próxima foto/ }))
    await user.click(within(dialog).getByRole('button', { name: /Próxima foto/ }))
    expect(within(dialog).getByAltText('Foto 6 de 6 da entrada Mosaico')).toBeInTheDocument()
  })

  it('6 fotos com a quarta indisponível: o indicador continua e abre a galeria', async () => {
    const user = userEvent.setup()
    const fourthPath = photoPaths(6)[3]
    const api = backend({
      entries: [mosaicEntry(6)],
      extra: (call) =>
        call.path === '/storage/v1/object/sign/trip-journal'
          ? {
              status: 200,
              body: photoPaths(6).map((path) => ({
                error: path === fourthPath ? 'x' : null,
                path,
                signedURL: path === fourthPath ? null : `/object/sign/trip-journal/${path}?t=1`,
              })),
            }
          : undefined,
    })
    renderPage(api.fetch)
    const entry = await card('Entrada Mosaico')
    await within(entry).findByAltText('Foto 1 de 6 da entrada Mosaico')
    const more = within(entry).getByRole('button', { name: /Ver mais 2 fotos na galeria/ })
    await user.click(more)
    expect(
      within(screen.getByRole('dialog')).getByAltText(/Foto 1 de [0-9] da entrada Mosaico/),
    ).toBeInTheDocument()
  })
})
