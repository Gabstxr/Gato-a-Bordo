import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '@/features/auth/auth-context'
import type { MemberRole } from '@/features/members/roles'
import { imageFile } from '@/test/fake-image'
import { fakeAuth, fakeSession, testClient } from '@/test/fake-auth'
import { scriptedFetch, type ScriptedCall, type ScriptedReply } from '@/test/fake-scripted-fetch'

import { JournalScreen } from './journal-screen'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ME = fakeSession().user.id
const OTHER = '00000000-0000-4000-8000-000000000002'
const LIST_PATH = `/viagens/${TRIP_ID}/diario`
const REST = '/rest/v1/journal_entries'
const OBJECTS = '/storage/v1/object/trip-journal'

const OLD_A = `${TRIP_ID}/e1/aaaaaaaa-0000-4000-8000-000000000001.jpg`
const OLD_B = `${TRIP_ID}/e1/aaaaaaaa-0000-4000-8000-000000000002.png`

const MINE = {
  id: 'e1',
  trip_id: TRIP_ID,
  day: '2026-11-17',
  title: 'Alfama',
  body: 'Subimos até o mirante.',
  photo_paths: [OLD_A, OLD_B],
  created_by: ME,
  created_at: '2026-11-17T10:00:00Z',
}
const THEIRS = { ...MINE, id: 'e2', created_by: OTHER, photo_paths: [] }

interface Options {
  role?: MemberRole
  entries?: unknown[]
  /** Respostas do insert, em ordem; depois do último, sucesso. */
  inserts?: ScriptedReply[]
  uploads?: ScriptedReply[]
  patch?: ScriptedReply
}

function backend({
  role = 'editor',
  entries = [MINE, THEIRS],
  inserts = [],
  uploads,
  patch,
}: Options = {}) {
  let insert = 0
  let upload = 0
  return scriptedFetch((call: ScriptedCall): ScriptedReply => {
    if (call.path === REST) {
      if (call.method === 'GET') {
        // Busca por id (`id=eq.<id>`, tela de editar) ou lista da viagem.
        const byId = /(?:^|&)id=eq\.([^&]+)/.exec(call.search)?.[1]
        return {
          status: 200,
          body:
            byId === undefined
              ? entries
              : entries.filter((item) => (item as { id: string }).id === byId),
        }
      }
      if (call.method === 'POST') {
        const reply = inserts[insert]
        insert += 1
        return reply ?? { status: 201, body: [{ id: 'novo' }] }
      }
      if (call.method === 'PATCH') return patch ?? { status: 200, body: [{ id: 'e1' }] }
    }
    if (call.path === '/rest/v1/trip_members') {
      return {
        status: 200,
        body: [
          {
            user_id: ME,
            role,
            joined_at: '2026-11-01T00:00:00Z',
            profiles: { display_name: 'Eu' },
          },
        ],
      }
    }
    if (call.path === '/storage/v1/object/sign/trip-journal') {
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
    if (call.method === 'POST' && call.path.startsWith(`${OBJECTS}/`)) {
      const reply = uploads?.[upload]
      upload += 1
      return reply ?? { status: 200, body: { Key: call.path } }
    }
    if (call.method === 'DELETE' && call.path === OBJECTS) return { status: 200, body: [] }
    return undefined
  })
}

function renderScreen(
  fetch: typeof globalThis.fetch,
  { entryId, search = '' }: { entryId?: string; search?: string } = {},
) {
  const element = (
    <JournalScreen
      tripId={TRIP_ID}
      startDate="2026-11-16"
      endDate="2026-11-18"
      isExample={false}
      entryId={entryId}
    />
  )
  const router = createMemoryRouter(
    [
      { path: 'viagens/:tripId/diario/nova', element },
      { path: 'viagens/:tripId/diario/:entryId/editar', element },
      { path: 'viagens/:tripId/diario/:entryId', element: <p>Página da memória</p> },
      { path: 'viagens/:tripId/diario', element: <p>Lista do diário</p> },
    ],
    {
      initialEntries: [
        `${LIST_PATH}/${entryId === undefined ? 'nova' : `${entryId}/editar`}${search}`,
      ],
    },
  )
  const view = render(
    <AuthContext.Provider value={fakeAuth('signed-in', testClient(fetch))}>
      <RouterProvider router={router} />
    </AuthContext.Provider>,
  )
  return { router, unmount: view.unmount }
}

const jpg = (name = 'praia.jpg') => imageFile(name, 'image/jpeg')
const png = (name = 'rua.png') => imageFile(name, 'image/png')

/** `photo_paths` enviado no PATCH da entrada. */
function patchedPaths(calls: readonly ScriptedCall[]): string[] {
  const json = calls.find((call) => call.method === 'PATCH')?.json
  if (typeof json !== 'object' || json === null || !('photo_paths' in json)) {
    throw new Error('PATCH sem photo_paths')
  }
  const { photo_paths: paths } = json
  return Array.isArray(paths)
    ? paths.filter((path): path is string => typeof path === 'string')
    : []
}

function setup() {
  return userEvent.setup({ applyAccept: false })
}

async function fillBody(user: ReturnType<typeof setup>, text = 'Foi um dia lindo.') {
  await user.type(await screen.findByLabelText('Memória'), text)
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  URL.createObjectURL = vi.fn(() => 'blob:teste')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('JournalScreen: nova entrada', () => {
  it('leitor (viewer) pode escrever: insert, upload das fotos, update e volta à lista', async () => {
    const user = setup()
    const api = backend({ role: 'viewer' })
    const { router } = renderScreen(api.fetch)
    await fillBody(user)
    await user.type(screen.getByLabelText(/Título/), '  Primeiro dia  ')
    await user.upload(screen.getByLabelText(/Adicionar fotos/), [jpg(), png()])
    expect(screen.getByAltText('Pré-visualização de praia.jpg')).toBeInTheDocument()
    expect(screen.getByText(/2 de 6 fotos/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    await screen.findByText('Lista do diário')

    const writes = api
      .routes()
      .filter((route) => !route.startsWith('GET') && !route.includes('/object/sign/'))
    expect(writes[0]).toBe(`POST ${REST}`)
    expect(writes[1]).toMatch(/^POST \/storage\/v1\/object\/trip-journal\/.+\.jpg$/)
    expect(writes[2]).toMatch(/^POST \/storage\/v1\/object\/trip-journal\/.+\.png$/)
    expect(writes[3]).toBe(`PATCH ${REST}`)

    const insert = api.calls.find((call) => call.method === 'POST' && call.path === REST)?.json
    expect(insert).toMatchObject({
      trip_id: TRIP_ID,
      title: 'Primeiro dia',
      body: 'Foi um dia lindo.',
    })
    expect(insert).not.toHaveProperty('photo_paths')
    expect(router.state.location.pathname).toBe(LIST_PATH)
    expect(router.state.location.state).toBeNull()
  })

  it('texto obrigatório: sem texto, mostra o erro e não chama o servidor', async () => {
    const user = setup()
    const api = backend()
    renderScreen(api.fetch)
    await screen.findByLabelText('Memória')
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    expect(await screen.findByText('Escreva a memória.')).toBeInTheDocument()
    expect(screen.getByLabelText('Memória')).toHaveAttribute('aria-invalid', 'true')
    expect(api.routes().filter((route) => route.startsWith('POST'))).toEqual([])
  })

  it('o dia vem de ?dia= e a lista só tem os dias da viagem', async () => {
    renderScreen(backend().fetch, { search: '?dia=2026-11-18' })
    const day = await screen.findByLabelText('Dia')
    expect(day).toHaveValue('2026-11-18')
    const options = within(day).getAllByRole('option')
    expect(options.map((option) => option.getAttribute('value'))).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
    ])
    expect(options[0]).toHaveTextContent(/^Dia 1 · /)
  })

  it('contador de caracteres do texto', async () => {
    const user = setup()
    renderScreen(backend().fetch)
    await fillBody(user, 'abc')
    expect(screen.getByText('3 de 10000 caracteres')).toBeInTheDocument()
  })

  it('falha parcial: salva com as fotos que subiram e leva o aviso à lista', async () => {
    const user = setup()
    const api = backend({ uploads: [undefined, { status: 400, body: { message: 'x' } }] })
    const { router } = renderScreen(api.fetch)
    await fillBody(user)
    await user.upload(screen.getByLabelText(/Adicionar fotos/), [jpg('ok.jpg'), png('falhou.png')])
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    await screen.findByText('Lista do diário')
    expect(router.state.location.state).toEqual({
      journalWarning: expect.stringContaining('falhou.png') as string,
    })
    expect(patchedPaths(api.calls)).toHaveLength(1)
  })
})

describe('JournalScreen: reenvio e falhas', () => {
  it('erro de rede no insert: mantém o formulário e o reenvio usa o mesmo id', async () => {
    const user = setup()
    const api = backend({ inserts: ['network-error'] })
    renderScreen(api.fetch)
    await fillBody(user)
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    expect(await screen.findByText(/Confira sua internet/)).toBeInTheDocument()
    expect(screen.getByLabelText('Memória')).toHaveValue('Foi um dia lindo.')

    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    await screen.findByText('Lista do diário')

    const inserts = api.calls.filter((call) => call.method === 'POST' && call.path === REST)
    expect(inserts).toHaveLength(2)
    const ids = inserts.map((call) => (call.json as { id: string }).id)
    expect(ids[0]).toBeTruthy()
    expect(ids[1]).toBe(ids[0])
  })

  it('23505 no reenvio: segue o fluxo sem mostrar erro', async () => {
    const user = setup()
    const duplicate: ScriptedReply = {
      status: 409,
      body: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "journal_entries_pkey"',
      },
    }
    const api = backend({ inserts: [duplicate] })
    renderScreen(api.fetch)
    await fillBody(user)
    await user.upload(screen.getByLabelText(/Adicionar fotos/), [jpg()])
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    await screen.findByText('Lista do diário')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    const patch = api.calls.find((call) => call.method === 'PATCH')
    expect(patch?.json).toMatchObject({ body: 'Foi um dia lindo.' })
  })

  it('update final com falha: avisa que o texto já foi salvo e mantém o formulário', async () => {
    const user = setup()
    const api = backend({ patch: { status: 403, body: { code: '42501', message: 'negado' } } })
    renderScreen(api.fetch)
    await fillBody(user)
    await user.upload(screen.getByLabelText(/Adicionar fotos/), [jpg()])
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    expect(await screen.findByText(/O texto da entrada já foi salvo/)).toBeInTheDocument()
    expect(screen.queryByText('Lista do diário')).not.toBeInTheDocument()
    expect(api.routes()).toContain(`DELETE ${OBJECTS}`)
  })

  it('dia fora da janela (P0001) vira mensagem em português', async () => {
    const user = setup()
    const api = backend({
      inserts: [{ status: 400, body: { code: 'P0001', message: 'journal_day_out_of_window' } }],
    })
    renderScreen(api.fetch)
    await fillBody(user)
    await user.click(screen.getByRole('button', { name: 'Guardar no diário' }))
    expect(await screen.findByText('Escolha um dia da viagem.')).toBeInTheDocument()
  })
})

describe('JournalScreen: fotos no formulário', () => {
  it('recusa tipo e tamanho inválidos antes do upload, com mensagem', async () => {
    const user = setup()
    renderScreen(backend().fetch)
    const input = await screen.findByLabelText(/Adicionar fotos/)
    const big = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'grande.png', { type: 'image/png' })
    await user.upload(input, [new File(['x'], 'anim.gif', { type: 'image/gif' }), big])
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('anim.gif: Escolha uma imagem JPEG, PNG ou WebP.')
    expect(alert).toHaveTextContent('grande.png: A foto precisa ter no máximo 8 MB.')
    expect(screen.getByText(/0 de 6 fotos/)).toBeInTheDocument()
  })

  it('limite de 6 fotos: a sétima fica de fora, com mensagem clara, e o campo trava', async () => {
    const user = setup()
    renderScreen(backend().fetch)
    const input = await screen.findByLabelText(/Adicionar fotos/)
    await user.upload(
      input,
      Array.from({ length: 7 }, (_, index) => jpg(`f${String(index)}.jpg`)),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(/até 6 fotos\. 1 foto ficou de fora/)
    expect(screen.getByText(/6 de 6 fotos/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Limite de fotos atingido/)).toBeDisabled()
  })

  it('remover uma foto nova libera a vaga e revoga a URL da prévia', async () => {
    const user = setup()
    renderScreen(backend().fetch)
    await user.upload(await screen.findByLabelText(/Adicionar fotos/), [jpg('a.jpg')])
    await user.click(screen.getByRole('button', { name: /Remover a foto nova 1: a\.jpg/ }))
    expect(screen.queryByAltText('Pré-visualização de a.jpg')).not.toBeInTheDocument()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:teste')
    expect(screen.getByText(/0 de 6 fotos/)).toBeInTheDocument()
  })

  it('revoga as prévias ao desmontar', async () => {
    const user = setup()
    const { unmount } = renderScreen(backend().fetch)
    await user.upload(await screen.findByLabelText(/Adicionar fotos/), [jpg('a.jpg')])
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:teste')
  })

  it('aceita imagem colada (Ctrl+V) no formulário', async () => {
    const user = setup()
    renderScreen(backend().fetch)
    const body = await screen.findByLabelText('Memória')
    await user.click(body)
    const file = png('colada.png')
    const form = body.closest('form')
    if (!form) throw new Error('sem formulário')
    fireEvent.paste(form, { clipboardData: { files: [file], items: [], types: ['Files'] } })
    expect(await screen.findByAltText('Pré-visualização de colada.png')).toBeInTheDocument()
  })
})

describe('JournalScreen: editar', () => {
  it('autor edita: remover grava o update primeiro e só depois apaga o arquivo', async () => {
    const user = setup()
    const api = backend()
    renderScreen(api.fetch, { entryId: 'e1' })
    expect(await screen.findByLabelText('Memória')).toHaveValue('Subimos até o mirante.')
    expect(screen.getByLabelText(/Título/)).toHaveValue('Alfama')

    await user.click(screen.getByRole('button', { name: 'Remover a foto salva 1' }))
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    // Editar volta à página da memória, não à grade.
    await screen.findByText('Página da memória')

    const writes = api
      .routes()
      .filter((route) => !route.startsWith('GET') && !route.includes('/object/sign/'))
    expect(writes).toEqual([`PATCH ${REST}`, `DELETE ${OBJECTS}`])
    const patch = api.calls.find((call) => call.method === 'PATCH')
    expect(patch?.json).toMatchObject({ photo_paths: [OLD_B] })
    expect(api.calls.find((call) => call.method === 'DELETE')?.json).toEqual({ prefixes: [OLD_A] })
  })

  it('adicionar: envia as novas e grava as atuais mais as novas', async () => {
    const user = setup()
    const api = backend()
    renderScreen(api.fetch, { entryId: 'e1' })
    await user.upload(await screen.findByLabelText(/Adicionar fotos/), [jpg('nova.jpg')])
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await screen.findByText('Página da memória')

    const writes = api
      .routes()
      .filter((route) => !route.startsWith('GET') && !route.includes('/object/sign/'))
    expect(writes[0]).toMatch(/^POST \/storage\/v1\/object\/trip-journal\/.+\.jpg$/)
    expect(writes[1]).toBe(`PATCH ${REST}`)
    expect(writes).toHaveLength(2)
    const paths = patchedPaths(api.calls)
    expect(paths.slice(0, 2)).toEqual([OLD_A, OLD_B])
    expect(paths).toHaveLength(3)
  })

  it('com 6 fotos salvas, o campo de novas fotos fica travado até remover uma', async () => {
    const user = setup()
    const six = Array.from(
      { length: 6 },
      (_, index) => `${TRIP_ID}/e1/aaaaaaaa-0000-4000-8000-00000000000${String(index)}.jpg`,
    )
    renderScreen(backend({ entries: [{ ...MINE, photo_paths: six }] }).fetch, { entryId: 'e1' })
    expect(await screen.findByLabelText(/Limite de fotos atingido/)).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remover a foto salva 1' }))
    expect(screen.getByLabelText(/Adicionar fotos/)).toBeEnabled()
  })

  it('quem não é o autor vê o aviso de que só o autor edita', async () => {
    renderScreen(backend().fetch, { entryId: 'e2' })
    expect(
      await screen.findByRole('heading', { name: 'Só quem escreveu edita a entrada' }),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Memória')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar à memória' })).toHaveAttribute(
      'href',
      `${LIST_PATH}/e2`,
    )
  })

  it('o dono também não edita a entrada de outra pessoa', async () => {
    renderScreen(backend({ role: 'owner' }).fetch, { entryId: 'e2' })
    expect(
      await screen.findByRole('heading', { name: 'Só quem escreveu edita a entrada' }),
    ).toBeInTheDocument()
  })

  it('a entrada editada vem de uma busca por id, não da lista', async () => {
    const api = backend()
    renderScreen(api.fetch, { entryId: 'e1' })
    await screen.findByLabelText('Memória')
    const gets = api.calls.filter((call) => call.method === 'GET' && call.path === REST)
    expect(gets.some((call) => call.search.includes('id=eq.e1'))).toBe(true)
  })

  it('entrada inexistente', async () => {
    renderScreen(backend().fetch, { entryId: 'nao-existe' })
    expect(
      await screen.findByRole('heading', { name: 'Entrada não encontrada' }),
    ).toBeInTheDocument()
  })

  it('0 linhas atualizadas (perdeu a permissão) vira mensagem de permissão', async () => {
    const user = setup()
    renderScreen(backend({ patch: { status: 200, body: [] } }).fetch, { entryId: 'e1' })
    await screen.findByLabelText('Memória')
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(await screen.findByText(/sumiu ou você não tem permissão/)).toBeInTheDocument()
  })
})

describe('JournalScreen: estados de página', () => {
  it('carregando e erro com "Tentar de novo"', async () => {
    const user = setup()
    const failing = scriptedFetch((call): ScriptedReply =>
      call.path === REST ? { status: 500, body: { message: 'x' } } : { status: 200, body: [] },
    )
    renderScreen(failing.fetch)
    expect(screen.getByText('Carregando…')).toBeInTheDocument()
    expect(await screen.findByText('Não conseguimos carregar o diário')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
    void user
  })

  it('quem não é membro não escreve', async () => {
    const api = scriptedFetch((call): ScriptedReply => {
      if (call.path === REST) return { status: 200, body: [] }
      return { status: 200, body: [] }
    })
    renderScreen(api.fetch)
    expect(
      await screen.findByRole('heading', { name: 'Só quem está na viagem escreve' }),
    ).toBeInTheDocument()
  })

  it('viagem de exemplo: explica e não grava', () => {
    render(
      <AuthContext.Provider value={fakeAuth('signed-in', testClient())}>
        <JournalScreen tripId="exemplo" startDate="2026-11-16" endDate="2026-11-18" isExample />
      </AuthContext.Provider>,
    )
    expect(screen.getByRole('heading', { name: 'Aqui você escreve o diário' })).toBeInTheDocument()
    expect(within(document.body).queryByLabelText('Memória')).toBeNull()
  })
})
