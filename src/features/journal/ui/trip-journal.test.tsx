import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { MemberRole } from '@/features/members/roles'
import type { Trip } from '@/features/trips/types'
import { TripJournalEntryPage } from '@/pages/trip-journal-entry-page'
import { TripJournalPage } from '@/pages/trip-journal-page'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { scriptedFetch, type ScriptedCall, type ScriptedReply } from '@/test/fake-scripted-fetch'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ME = fakeSession().user.id
const OTHER = '00000000-0000-4000-8000-000000000002'
const REST = '/rest/v1/journal_entries'
const OBJECTS = '/storage/v1/object/trip-journal'
const SIGN = '/storage/v1/object/sign/trip-journal'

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
    if (call.method === 'POST' && call.path === SIGN) {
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

/** Abre `path` (relativo à viagem): `diario` é a grade, `diario/:id` a página da memória. */
function renderPage(
  fetch: typeof globalThis.fetch,
  path = 'diario',
  state?: unknown,
  trip: Trip = TRIP,
) {
  const router = createMemoryRouter(
    [
      {
        path: 'viagens/:tripId',
        element: <Outlet context={{ trip, isExample: false }} />,
        children: [
          { path: 'diario', element: <TripJournalPage /> },
          { path: 'diario/nova', element: <p>Nova memória</p> },
          { path: 'diario/:entryId', element: <TripJournalEntryPage /> },
          { path: 'diario/:entryId/editar', element: <p>Editar memória</p> },
        ],
      },
    ],
    { initialEntries: [{ pathname: `/viagens/${TRIP_ID}/${path}`, state }] },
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

/** Página de uma memória já carregada (o título é o h2). */
async function openEntry(fetch: typeof globalThis.fetch, id: string, name: string) {
  const view = renderPage(fetch, `diario/${id}`)
  await screen.findByRole('heading', { level: 2, name })
  return view
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Diário: grade', () => {
  it('mostra o carregando e depois os dias em ordem de data, com "Dia N"', async () => {
    renderPage(backend().fetch)
    expect(screen.getByText('Carregando o diário…')).toBeInTheDocument()

    await screen.findByRole('heading', { level: 3, name: /Dia 2/ })
    const days = screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    expect(days).toEqual(['Dia 1 · seg., 16 de nov.', 'Dia 2 · ter., 17 de nov.'])
  })

  it('cada dia é uma folha pautada, com as memórias na ordem em que foram escritas', async () => {
    renderPage(backend().fetch)
    const section = await screen.findByRole('region', { name: /Dia 2/ })
    const titles = within(section)
      .getAllByRole('article')
      .map((article) => article.getAttribute('aria-label'))
    expect(titles).toEqual(['Memória Cedo', 'Memória Alfama', 'Memória Memória de Eu Mesma'])
    expect(section.querySelector('.paper-ruled')).not.toBeNull()
  })

  it('a memória traz o título que leva à página, o texto e a assinatura; sem ações', async () => {
    renderPage(backend().fetch)
    const chegada = await card('Memória Chegada')
    expect(within(chegada).getByRole('link', { name: 'Chegada' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/e1`,
    )
    expect(within(chegada).getByText('Eu Mesma')).toBeInTheDocument()
    const excerpt = within(chegada).getByText(/Linha 1/)
    expect(excerpt).toHaveClass('whitespace-pre-line')
    expect(excerpt.className).not.toMatch(/line-clamp/)
    expect(within(chegada).queryByText(/Continuar lendo/)).toBeNull()
    expect(within(chegada).queryByRole('button')).toBeNull()
    expect(within(chegada).queryByRole('link', { name: /Editar/ })).toBeNull()
  })

  it('memória sem título leva o nome de quem escreveu', async () => {
    renderPage(backend().fetch)
    const untitled = await card('Memória Memória de Eu Mesma')
    expect(within(untitled).getByRole('link', { name: 'Memória de Eu Mesma' })).toBeInTheDocument()
  })

  it('texto longo é cortado na folha e "Continuar lendo" abre o resto ali mesmo', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    const untitled = await card('Memória Memória de Eu Mesma')
    const body = within(untitled).getByText(LONG_BODY.slice(0, 20), { exact: false })
    expect(body).toHaveClass('line-clamp-8')
    const toggle = within(untitled).getByRole('button', { name: /Continuar lendo/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', body.id)

    await user.click(toggle)
    expect(body.className).not.toMatch(/line-clamp/)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('Mostrar menos')
    expect(screen.getByRole('region', { name: /Dia 2/ })).toBeInTheDocument()

    await user.click(toggle)
    expect(body).toHaveClass('line-clamp-8')
  })

  it('com fotos: a colagem assina as fotos dela e a memória diz quantas são', async () => {
    const api = backend()
    renderPage(api.fetch)
    const alfama = await card('Memória Alfama')
    await waitFor(() => {
      expect(alfama.querySelector('img')?.getAttribute('src')).toContain(PHOTO_A)
    })
    expect(within(alfama).getByText('2 fotos')).toBeInTheDocument()
    expect(alfama.querySelectorAll('img')).toHaveLength(2)
    const signCalls = api.calls.filter((call) => call.path === SIGN)
    expect(signCalls).toHaveLength(1)
    expect(signCalls[0]?.json).toMatchObject({ paths: [PHOTO_A, PHOTO_B] })
  })

  it('foto da colagem que não pôde ser assinada mostra "Foto indisponível"', async () => {
    const api = backend({
      extra: (call) =>
        call.path === SIGN
          ? { status: 200, body: [{ error: 'x', path: PHOTO_A, signedURL: null }] }
          : undefined,
    })
    renderPage(api.fetch)
    const alfama = await card('Memória Alfama')
    expect((await within(alfama).findAllByText('Foto indisponível')).length).toBeGreaterThan(0)
  })

  it('com mais de 3 fotos, a colagem mostra 3 e "+N"; só essas são assinadas', async () => {
    const paths = [1, 2, 3, 4, 5].map(
      (n) => `${TRIP_ID}/m5/aaaaaaaa-0000-4000-8000-00000000000${String(n)}.jpg`,
    )
    const api = backend({
      entries: [row({ id: 'm5', day: '2026-11-17', title: 'Muitas', photo_paths: paths })],
    })
    renderPage(api.fetch)
    const entry = await card('Memória Muitas')
    await waitFor(() => {
      expect(entry.querySelectorAll('img')).toHaveLength(3)
    })
    expect(within(entry).getByText('+2')).toBeInTheDocument()
    expect(within(entry).getByText('5 fotos')).toBeInTheDocument()
    const signCalls = api.calls.filter((call) => call.path === SIGN)
    expect(signCalls.at(-1)?.json).toMatchObject({ paths: paths.slice(0, 3) })
  })

  it('clicar numa foto da colagem abre o carrossel ali mesmo, sem trocar de página', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    const alfama = await card('Memória Alfama')
    const second = within(alfama).getByRole('button', {
      name: 'Ver foto 2 de 2 da memória Alfama',
    })
    await waitFor(() => {
      expect(second.querySelector('img')).not.toBeNull()
    })

    await user.click(second)
    const dialog = screen.getByRole('dialog')
    expect(
      within(dialog).getByAltText('Foto 2 de 2 da memória Alfama').getAttribute('src'),
    ).toContain(PHOTO_B)
    // Continua no Diário: a memória segue na tela, atrás do carrossel.
    expect(screen.getByRole('article', { name: 'Memória Alfama' })).toBeInTheDocument()
    const thumbs = within(within(dialog).getByRole('list', { name: 'Escolher foto' })).getAllByRole(
      'button',
    )
    expect(thumbs[1]).toHaveAttribute('aria-current', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Próxima foto' }))
    expect(within(dialog).getByAltText('Foto 1 de 2 da memória Alfama')).toBeInTheDocument()
    expect(thumbs[0]).toHaveAttribute('aria-current', 'true')

    await user.click(within(dialog).getByRole('button', { name: 'Ver foto 2' }))
    expect(within(dialog).getByAltText('Foto 2 de 2 da memória Alfama')).toBeInTheDocument()

    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(second).toHaveFocus()
  })

  it('deslizar o dedo na foto troca de foto', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    const alfama = await card('Memória Alfama')
    await user.click(
      within(alfama).getByRole('button', { name: 'Ver foto 1 de 2 da memória Alfama' }),
    )
    const dialog = screen.getByRole('dialog')
    const photo = await within(dialog).findByAltText('Foto 1 de 2 da memória Alfama')
    const stage = photo.closest('[data-swipe-area]')
    if (!stage) throw new Error('foto fora da área de deslizar')
    fireEvent.pointerDown(stage, { clientX: 300 })
    fireEvent.pointerUp(stage, { clientX: 180 })
    expect(within(dialog).getByAltText('Foto 2 de 2 da memória Alfama')).toBeInTheDocument()
  })

  it('o carrossel de uma memória com muitas fotos assina também as que não estão na colagem', async () => {
    const user = userEvent.setup()
    const paths = [1, 2, 3, 4, 5].map(
      (n) => `${TRIP_ID}/m5/aaaaaaaa-0000-4000-8000-00000000000${String(n)}.jpg`,
    )
    const api = backend({
      entries: [row({ id: 'm5', day: '2026-11-17', title: 'Muitas', photo_paths: paths })],
    })
    renderPage(api.fetch)
    const entry = await card('Memória Muitas')
    await user.click(
      within(entry).getByRole('button', { name: 'Ver foto 3 de 5 da memória Muitas, e mais 2' }),
    )
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getAllByRole('button', { name: /^Ver foto \d$/ })).toHaveLength(5)
    await waitFor(() => {
      const signed = api.calls
        .filter((call) => call.path === SIGN)
        .flatMap((call) => (call.json as { paths: string[] }).paths)
      expect(new Set(signed)).toEqual(new Set(paths))
    })
    await user.click(within(dialog).getByRole('button', { name: 'Ver foto 5' }))
    expect(
      (await within(dialog).findByAltText('Foto 5 de 5 da memória Muitas')).getAttribute('src'),
    ).toContain(paths[4])
  })

  it('filtro "Só as minhas" esconde as memórias dos outros, e "De todos" volta', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch)
    await card('Memória Alfama')
    expect(screen.getByRole('button', { name: 'De todos' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Só as minhas' }))
    expect(screen.queryByRole('article', { name: 'Memória Alfama' })).not.toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Memória Chegada' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'De todos' }))
    expect(screen.getByRole('article', { name: 'Memória Alfama' })).toBeInTheDocument()
  })

  it('"Só as minhas" sem nenhuma memória minha oferece voltar a todos', async () => {
    const user = userEvent.setup()
    renderPage(backend({ entries: [ENTRIES[1]] }).fetch)
    await card('Memória Alfama')
    await user.click(screen.getByRole('button', { name: 'Só as minhas' }))
    expect(screen.getByText(/Você ainda não escreveu nada/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mostrar de todos' }))
    expect(screen.getByRole('article', { name: 'Memória Alfama' })).toBeInTheDocument()
  })

  it('só mostra 10 dias por vez, com "Ver mais dias"', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 12 }, (_, index) =>
      row({ id: `d${String(index)}`, day: `2026-11-${String(index + 1).padStart(2, '0')}` }),
    )
    renderPage(backend({ entries: many }).fetch)
    await screen.findByRole('heading', { level: 3, name: /1 de nov/ })
    expect(screen.getAllByRole('article')).toHaveLength(10)
    await user.click(screen.getByRole('button', { name: /Ver mais dias/ }))
    expect(screen.getAllByRole('article')).toHaveLength(12)
    expect(screen.queryByRole('button', { name: /Ver mais dias/ })).toBeNull()
  })

  it('a fileira de dias leva à folha de um dia com memórias, mesmo escondida', async () => {
    const user = userEvent.setup()
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    // Viagem de 12 dias, uma memória por dia: o Dia 12 começa escondido.
    const many = Array.from({ length: 12 }, (_, index) =>
      row({ id: `d${String(index)}`, day: `2026-11-${String(index + 1).padStart(2, '0')}` }),
    )
    renderPage(backend({ entries: many }).fetch, 'diario', undefined, {
      ...TRIP,
      startDate: '2026-11-01',
      endDate: '2026-11-12',
    })
    const nav = await screen.findByRole('navigation', { name: 'Dias da viagem no diário' })
    await user.click(within(nav).getByRole('button', { name: /Dia 12.*1 memória/ }))
    const heading = screen.getByRole('heading', { level: 3, name: /Dia 12/ })
    expect(heading).toHaveFocus()
    expect(scrollIntoView).toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('viagem longa: a fileira mostra os meses e marca o dia de hoje', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 3, 12))
    try {
      renderPage(
        backend({ entries: [row({ id: 'n1', day: '2026-11-20' })] }).fetch,
        'diario',
        undefined,
        {
          ...TRIP,
          startDate: '2026-11-20',
          endDate: '2026-12-25',
        },
      )
      const nav = await screen.findByRole('navigation', { name: 'Dias da viagem no diário' })
      expect(within(nav).getByText('novembro')).toBeInTheDocument()
      expect(within(nav).getByText('dezembro')).toBeInTheDocument()
      const today = within(nav).getByRole('link', { current: 'date' })
      expect(today).toHaveTextContent(/Dia 14\s*hoje/)
      expect(today).toHaveAttribute('href', `/viagens/${TRIP_ID}/diario/nova?dia=2026-12-03`)
    } finally {
      vi.useRealTimers()
    }
  })

  it('viagem curta: sem nomes de mês nem dia de hoje fora das datas', async () => {
    renderPage(backend().fetch)
    const nav = await screen.findByRole('navigation', { name: 'Dias da viagem no diário' })
    expect(within(nav).queryByText('novembro')).toBeNull()
    expect(within(nav).queryByText('hoje')).toBeNull()
  })

  it('na fileira, um dia sem memória leva a escrever nele', async () => {
    renderPage(backend().fetch)
    const nav = await screen.findByRole('navigation', { name: 'Dias da viagem no diário' })
    expect(within(nav).getByRole('link', { name: /Dia 3.*escrever neste dia/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/nova?dia=2026-11-18`,
    )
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
    expect(await screen.findByText('Não conseguimos carregar o diário')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await card('Memória Chegada')).toBeInTheDocument()
  })

  it('aviso de fotos que não subiram vem do formulário e pode ser dispensado', async () => {
    const user = userEvent.setup()
    renderPage(backend().fetch, 'diario', { journalWarning: 'A foto x.jpg não subiu.' })
    expect(await screen.findByText('A foto x.jpg não subiu.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByText('A foto x.jpg não subiu.')).not.toBeInTheDocument()
  })

  it('quem não aparece como membro lê, mas não vê "Escrever"', async () => {
    const api = scriptedFetch((call): ScriptedReply => {
      if (call.path === REST) return { status: 200, body: ENTRIES }
      if (call.path === '/rest/v1/trip_members') return { status: 200, body: [] }
      if (call.path === SIGN) return { status: 200, body: [] }
      return undefined
    })
    renderPage(api.fetch)
    await card('Memória Chegada')
    expect(screen.queryByRole('link', { name: /Escrever/ })).toBeNull()
  })
})

describe('Memória: página', () => {
  it('clicar no cartão abre a memória com o texto inteiro, o dia e o autor', async () => {
    const user = userEvent.setup()
    const { router } = renderPage(backend().fetch)
    await user.click(within(await card('Memória Chegada')).getByRole('link', { name: 'Chegada' }))
    expect(await screen.findByRole('heading', { level: 2, name: 'Chegada' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/diario/e1`)
    expect(screen.getByText('Dia 1 · seg., 16 de nov.')).toBeInTheDocument()
    const body = screen.getByText(/Linha 1/)
    expect(body.textContent).toBe('Linha 1\nLinha 2')
    expect(body.className).not.toMatch(/line-clamp/)
    expect(screen.getByRole('link', { name: 'Diário' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario`,
    )
  })

  it('texto longo aparece inteiro, sem recorte', async () => {
    await openEntry(backend().fetch, 'e3', 'Memória de Eu Mesma')
    expect(screen.getByText(/Caminhamos/).className).not.toMatch(/line-clamp/)
  })

  it('"Anterior" e "Próxima" seguem a ordem da grade', async () => {
    await openEntry(backend().fetch, 'e2', 'Alfama')
    const nav = screen.getByRole('navigation', { name: 'Outras memórias' })
    expect(within(nav).getByRole('link', { name: /Anterior/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/e4`,
    )
    expect(within(nav).getByRole('link', { name: /Próxima/ })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/e3`,
    )
  })

  it('memória que não existe mais mostra o aviso com volta ao diário', async () => {
    renderPage(backend().fetch, 'diario/sumiu')
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Memória não encontrada' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar ao diário' })).toBeInTheDocument()
  })

  it('aviso de fotos que não subiram também aparece na memória (volta da edição)', async () => {
    renderPage(backend().fetch, 'diario/e1', { journalWarning: 'A foto y.jpg não subiu.' })
    expect(await screen.findByText('A foto y.jpg não subiu.')).toBeInTheDocument()
  })
})

describe('Memória: permissões', () => {
  it('leitor (viewer) edita e apaga a própria memória', async () => {
    await openEntry(backend({ role: 'viewer' }).fetch, 'e1', 'Chegada')
    expect(screen.getByRole('link', { name: 'Editar' })).toHaveAttribute(
      'href',
      `/viagens/${TRIP_ID}/diario/e1/editar`,
    )
    expect(screen.getByRole('button', { name: 'Apagar' })).toBeInTheDocument()
  })

  it('memória de outra pessoa: o leitor não edita nem apaga', async () => {
    await openEntry(backend({ role: 'viewer' }).fetch, 'e2', 'Alfama')
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apagar' })).toBeNull()
  })

  it('dono apaga a memória de outra pessoa, mas não a edita', async () => {
    await openEntry(backend({ role: 'owner' }).fetch, 'e2', 'Alfama')
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Apagar' })).toBeInTheDocument()
  })

  it('editor também não edita nem apaga a memória de outro', async () => {
    await openEntry(backend({ role: 'editor' }).fetch, 'e2', 'Alfama')
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apagar' })).toBeNull()
  })
})

describe('Memória: apagar', () => {
  it('pede confirmação, lista a pasta, apaga a linha, remove os arquivos e volta ao diário', async () => {
    const user = userEvent.setup()
    const api = backend()
    const { router } = await openEntry(api.fetch, 'e1', 'Chegada')
    await user.click(screen.getByRole('button', { name: 'Apagar' }))

    const dialog = screen.getByRole('dialog', { name: 'Apagar esta memória?' })
    expect(api.routes().some((route) => route.startsWith('DELETE'))).toBe(false)
    await user.click(within(dialog).getByRole('button', { name: 'Sim, apagar' }))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/diario`)
    })
    const routes = api.routes()
    const list = routes.indexOf('POST /storage/v1/object/list/trip-journal')
    const del = routes.indexOf(`DELETE ${REST}`)
    const remove = routes.indexOf(`DELETE ${OBJECTS}`)
    expect(list).toBeGreaterThan(-1)
    expect(del).toBeGreaterThan(list)
    expect(remove).toBeGreaterThan(del)
    expect(api.calls[remove]?.json).toEqual({ prefixes: [`${TRIP_ID}/e1/f1.jpg`] })
  })

  it('cancelar não apaga nada', async () => {
    const user = userEvent.setup()
    const api = backend()
    await openEntry(api.fetch, 'e1', 'Chegada')
    await user.click(screen.getByRole('button', { name: 'Apagar' }))
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(api.routes().some((route) => route.startsWith('DELETE'))).toBe(false)
  })

  it('falha ao apagar a linha aparece no diálogo; os arquivos ficam', async () => {
    const user = userEvent.setup()
    const failing = backend({
      extra: (call) =>
        call.method === 'DELETE' && call.path === REST
          ? { status: 403, body: { code: '42501', message: 'denied' } }
          : undefined,
    })
    await openEntry(failing.fetch, 'e1', 'Chegada')
    await user.click(screen.getByRole('button', { name: 'Apagar' }))
    await user.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    expect(await screen.findByText(/não tem permissão/)).toBeInTheDocument()
    expect(failing.routes()).not.toContain(`DELETE ${OBJECTS}`)
  })

  it('falha só na limpeza do Storage: volta ao diário sem erro', async () => {
    const user = userEvent.setup()
    const api = backend({
      extra: (call) =>
        call.method === 'DELETE' && call.path === OBJECTS
          ? { status: 500, body: { message: 'x' } }
          : undefined,
    })
    const { router } = await openEntry(api.fetch, 'e1', 'Chegada')
    await user.click(screen.getByRole('button', { name: 'Apagar' }))
    await user.click(screen.getByRole('button', { name: 'Sim, apagar' }))
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/viagens/${TRIP_ID}/diario`)
    })
  })
})

describe('Memória: fotos', () => {
  const photoPaths = (count: number) =>
    Array.from(
      { length: count },
      (_, i) => `${TRIP_ID}/m1/aaaaaaaa-0000-4000-8000-00000000010${String(i)}.jpg`,
    )
  const withPhotos = (count: number) =>
    row({ id: 'm1', day: '2026-11-17', title: 'Fotos', photo_paths: photoPaths(count) })

  it('mostra todas as fotos em grade, com lazy loading e alt descritivo', async () => {
    const api = backend({ entries: [withPhotos(6)] })
    await openEntry(api.fetch, 'm1', 'Fotos')
    const list = screen.getByRole('list', { name: 'Fotos da memória Fotos' })
    expect(list).toHaveClass('grid')
    const sixth = await within(list).findByAltText('Foto 6 de 6 da memória Fotos')
    expect(sixth).toHaveAttribute('loading', 'lazy')
    const signCalls = api.calls.filter((call) => call.path === SIGN)
    expect(signCalls.at(-1)?.json).toMatchObject({ paths: photoPaths(6) })
  })

  it('foto que não pôde ser assinada mostra "Foto indisponível"', async () => {
    const paths = photoPaths(2)
    const api = backend({
      entries: [withPhotos(2)],
      extra: (call) =>
        call.path === SIGN
          ? {
              status: 200,
              body: paths.map((path, i) => ({
                error: i === 0 ? 'x' : null,
                path,
                signedURL: i === 0 ? null : `/object/sign/trip-journal/${path}?t=1`,
              })),
            }
          : undefined,
    })
    await openEntry(api.fetch, 'm1', 'Fotos')
    expect(await screen.findByText('Foto indisponível')).toBeInTheDocument()
    expect(await screen.findByAltText('Foto 2 de 2 da memória Fotos')).toBeInTheDocument()
  })

  it('abre a foto grande num dialog, troca de foto, fecha com Esc e devolve o foco', async () => {
    const user = userEvent.setup()
    await openEntry(backend().fetch, 'e2', 'Alfama')
    const thumb = await screen.findByAltText('Foto 1 de 2 da memória Alfama')
    const thumbButton = thumb.closest('button')
    if (!thumbButton) throw new Error('miniatura sem botão')

    await user.click(thumbButton)
    const dialog = screen.getByRole('dialog')
    const big = within(dialog).getByAltText('Foto 1 de 2 da memória Alfama')
    expect(big.getAttribute('src')).toContain(PHOTO_A)

    await user.click(within(dialog).getByRole('button', { name: /Próxima foto/ }))
    expect(within(dialog).getByAltText('Foto 2 de 2 da memória Alfama')).toBeInTheDocument()

    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(thumbButton).toHaveFocus()
  })
})
