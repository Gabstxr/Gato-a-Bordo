import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { imageFile } from '@/test/fake-image'
import { testClient } from '@/test/fake-auth'
import { scriptedFetch, type ScriptedCall, type ScriptedReply } from '@/test/fake-scripted-fetch'

import {
  createJournalEntry,
  deleteJournalEntry,
  fetchJournalEntry,
  fetchJournalSnapshot,
  signJournalPhotoUrls,
  updateJournalEntry,
} from './journal-api'

const TRIP = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ENTRY = '11111111-2222-4333-8444-555555555555'
const REST = '/rest/v1/journal_entries'
const OBJECTS = '/storage/v1/object/trip-journal'
const PHOTO_PATH = new RegExp(
  `^POST ${OBJECTS}/${TRIP}/${ENTRY}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`,
)

const INPUT = { day: '2026-11-17', title: 'Praia', body: 'Foi lindo.' }

const jpg = (name = 'a.jpg') => imageFile(name, 'image/jpeg')
const png = (name = 'b.png') => imageFile(name, 'image/png')

const DUPLICATE = {
  status: 409,
  body: {
    code: '23505',
    message: 'duplicate key value violates unique constraint "journal_entries_pkey"',
  },
} as const

/** Recusa definitiva: o servidor respondeu com um código conhecido, o UPDATE não foi aplicado. */
const REFUSED = { status: 403, body: { code: '42501', message: 'negado' } } as const

const isUpload = (call: ScriptedCall) =>
  call.method === 'POST' && call.path.startsWith(`${OBJECTS}/`)
const isRemove = (call: ScriptedCall) => call.method === 'DELETE' && call.path === OBJECTS

interface Script {
  insert?: ScriptedReply
  /** Uma resposta por upload, na ordem; o que faltar dá 200. */
  uploads?: ScriptedReply[]
  patch?: ScriptedReply
  remove?: ScriptedReply
  list?: ScriptedReply
  deleteRow?: ScriptedReply
}

function backend(script: Script = {}) {
  let upload = 0
  return scriptedFetch((call): ScriptedReply => {
    if (call.path === REST) {
      if (call.method === 'POST') return script.insert ?? { status: 201, body: [{ id: ENTRY }] }
      if (call.method === 'PATCH') return script.patch ?? { status: 200, body: [{ id: ENTRY }] }
      if (call.method === 'DELETE') {
        return script.deleteRow ?? { status: 200, body: [{ id: ENTRY }] }
      }
    }
    if (isUpload(call)) {
      const reply = script.uploads?.[upload]
      upload += 1
      return reply ?? { status: 200, body: { Key: call.path, Id: 'x' } }
    }
    if (isRemove(call)) return script.remove ?? { status: 200, body: [] }
    if (call.method === 'POST' && call.path === '/storage/v1/object/list/trip-journal') {
      return script.list ?? { status: 200, body: [] }
    }
    return undefined
  })
}

function uploadedPaths(calls: readonly ScriptedCall[]): string[] {
  return calls.filter(isUpload).map((call) => call.path.replace(`${OBJECTS}/`, ''))
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createJournalEntry', () => {
  it('foto WebP sem encoder no navegador: sai como JPEG e o caminho usa .jpg', async () => {
    vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockImplementation(({ type } = {}) =>
      Promise.resolve(new Blob(['x'], { type: type === 'image/webp' ? 'image/png' : type })),
    )
    const api = backend()
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [imageFile('w.webp', 'image/webp')],
    })
    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: [] })
    const [path] = uploadedPaths(api.calls)
    expect(path).toMatch(/\.jpg$/)
    expect(api.calls.find((call) => call.method === 'PATCH')?.json).toEqual({
      photo_paths: [path],
    })
  })

  it('insere sem fotos, envia os arquivos e só então grava photo_paths', async () => {
    const api = backend()
    const progress = vi.fn()
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg(), png()],
      onProgress: progress,
    })

    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: [] })
    const routes = api.routes()
    expect(routes[0]).toBe(`POST ${REST}`)
    expect(routes[1]).toMatch(PHOTO_PATH)
    expect(routes[2]).toMatch(PHOTO_PATH)
    expect(routes[3]).toBe(`PATCH ${REST}`)
    expect(routes).toHaveLength(4)

    expect(api.calls[0]?.json).toEqual({
      id: ENTRY,
      trip_id: TRIP,
      day: '2026-11-17',
      title: 'Praia',
      body: 'Foi lindo.',
    })
    expect(api.calls[3]?.json).toEqual({ photo_paths: uploadedPaths(api.calls) })
    const [first, second] = uploadedPaths(api.calls)
    expect(first).toMatch(/\.jpg$/)
    expect(second).toMatch(/\.png$/)
    expect(first).not.toBe(second)
    expect(progress.mock.calls).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it('envia com upsert desligado', async () => {
    const api = backend()
    await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg()],
    })
    const call = api.fetch.mock.calls.find(([input]) => String(input).includes(`${OBJECTS}/`))
    const headers = new Headers(call?.[1]?.headers)
    expect(headers.get('x-upsert')).toBe('false')
  })

  it('sem fotos: só o insert', async () => {
    const api = backend()
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [],
    })
    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: [] })
    expect(api.routes()).toEqual([`POST ${REST}`])
  })

  it('update recusado de forma definitiva: remove os arquivos e informa que a entrada existe', async () => {
    const api = backend({ patch: REFUSED })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg(), png()],
    })

    expect(result).toMatchObject({ ok: false, reason: 'server', entryCreated: true })
    const removal = api.calls.find(isRemove)
    expect(removal).toBeDefined()
    expect(removal?.json).toEqual({ prefixes: uploadedPaths(api.calls) })
    expect(api.routes().at(-1)).toBe(`DELETE ${OBJECTS}`)
  })

  it('update com erro de rede (pode ter sido aplicado): mantém os arquivos', async () => {
    const api = backend({ patch: 'network-error' })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg(), png()],
    })
    expect(result).toMatchObject({ ok: false, reason: 'network', entryCreated: true })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('update com 500 sem código conhecido (resultado incerto): mantém os arquivos', async () => {
    const api = backend({ patch: { status: 504, body: { message: 'gateway timeout' } } })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg()],
    })
    expect(result).toMatchObject({ ok: false, code: 'unknown', entryCreated: true })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('falha parcial de upload: salva as que subiram e lista as que falharam', async () => {
    const api = backend({ uploads: [undefined, { status: 400, body: { message: 'x' } }] })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg('ok.jpg'), png('falhou.png')],
    })

    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: ['falhou.png'] })
    const patch = api.calls.find((call) => call.method === 'PATCH')
    const paths = uploadedPaths(api.calls)
    // O segundo upload foi recusado, mas o caminho tentado também aparece nas chamadas.
    expect(patch?.json).toEqual({ photo_paths: [paths[0]] })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('foto cujo conteúdo não bate com o tipo não é enviada (nem a original)', async () => {
    const api = backend()
    const fake = new File(['MZ-executavel'], 'virus.jpg', { type: 'image/jpeg' })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [fake, jpg('ok.jpg')],
    })
    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: ['virus.jpg'] })
    expect(uploadedPaths(api.calls)).toHaveLength(1)
  })

  it('todas as fotos falham: a entrada fica sem fotos, sem update', async () => {
    const bad = { status: 400, body: { message: 'x' } }
    const api = backend({ uploads: [bad, bad] })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg('a.jpg'), jpg('b.jpg')],
    })
    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: ['a.jpg', 'b.jpg'] })
    expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false)
  })

  it('reenvio (23505 na chave primária): segue o fluxo e regrava texto e fotos, sem erro', async () => {
    const api = backend({ insert: DUPLICATE })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg()],
    })

    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: [] })
    expect(api.routes()[0]).toBe(`POST ${REST}`)
    expect(api.routes()[1]).toMatch(PHOTO_PATH)
    expect(api.calls[2]?.json).toEqual({
      day: '2026-11-17',
      title: 'Praia',
      body: 'Foi lindo.',
      photo_paths: uploadedPaths(api.calls),
    })
  })

  it('reenvio sem fotos: regrava só o texto', async () => {
    const api = backend({ insert: DUPLICATE })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [],
    })
    expect(result).toEqual({ ok: true, id: ENTRY, failedPhotos: [] })
    expect(api.calls[1]?.json).toEqual({ day: '2026-11-17', title: 'Praia', body: 'Foi lindo.' })
  })

  it('erro do insert: para antes de enviar qualquer foto', async () => {
    const api = backend({
      insert: { status: 400, body: { code: 'P0001', message: 'journal_day_out_of_window' } },
    })
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: [jpg()],
    })
    expect(result).toEqual({
      ok: false,
      reason: 'server',
      code: 'day_out_of_window',
      entryCreated: false,
    })
    expect(api.routes()).toEqual([`POST ${REST}`])
  })

  it('RLS (42501) vira permissão; rede vira reason network', async () => {
    const denied = backend({
      insert: {
        status: 403,
        body: { code: '42501', message: 'new row violates row-level security' },
      },
    })
    expect(
      await createJournalEntry(testClient(denied.fetch), TRIP, {
        id: ENTRY,
        input: INPUT,
        files: [],
      }),
    ).toMatchObject({ ok: false, code: 'not_allowed', entryCreated: false })

    const offline = backend({ insert: 'network-error' })
    expect(
      await createJournalEntry(testClient(offline.fetch), TRIP, {
        id: ENTRY,
        input: INPUT,
        files: [jpg()],
      }),
    ).toMatchObject({ ok: false, reason: 'network', entryCreated: false })
    expect(offline.routes()).toEqual([`POST ${REST}`])
  })

  it('mais de 6 fotos é recusado antes de qualquer chamada', async () => {
    const api = backend()
    const result = await createJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      input: INPUT,
      files: Array.from({ length: 7 }, () => jpg()),
    })
    expect(result).toMatchObject({ ok: false, code: 'invalid_data' })
    expect(api.calls).toHaveLength(0)
  })
})

describe('updateJournalEntry', () => {
  const OLD_A = `${TRIP}/${ENTRY}/aaaaaaaa-0000-4000-8000-000000000001.jpg`
  const OLD_B = `${TRIP}/${ENTRY}/aaaaaaaa-0000-4000-8000-000000000002.jpg`
  const entry = { id: ENTRY, photoPaths: [OLD_A, OLD_B] }

  it('adicionar: envia as novas e depois grava as atuais mais as novas', async () => {
    const api = backend()
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [png()],
      removedPaths: [],
    })

    expect(result).toEqual({ ok: true, failedPhotos: [] })
    const routes = api.routes()
    expect(routes[0]).toMatch(PHOTO_PATH)
    expect(routes[1]).toBe(`PATCH ${REST}`)
    expect(routes).toHaveLength(2)
    expect(api.calls[1]?.json).toEqual({
      ...INPUT,
      photo_paths: [OLD_A, OLD_B, ...uploadedPaths(api.calls)],
    })
  })

  it('remover: grava primeiro o update sem as removidas e só depois apaga os arquivos', async () => {
    const api = backend()
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [],
      removedPaths: [OLD_A],
    })

    expect(result).toEqual({ ok: true, failedPhotos: [] })
    expect(api.routes()).toEqual([`PATCH ${REST}`, `DELETE ${OBJECTS}`])
    expect(api.calls[0]?.json).toEqual({ ...INPUT, photo_paths: [OLD_B] })
    expect(api.calls[1]?.json).toEqual({ prefixes: [OLD_A] })
  })

  it('adicionar e remover juntos: upload, update e só então a remoção', async () => {
    const api = backend()
    await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [jpg()],
      removedPaths: [OLD_B],
    })
    const routes = api.routes()
    expect(routes[0]).toMatch(PHOTO_PATH)
    expect(routes.slice(1)).toEqual([`PATCH ${REST}`, `DELETE ${OBJECTS}`])
    expect(api.calls[1]?.json).toEqual({
      ...INPUT,
      photo_paths: [OLD_A, ...uploadedPaths(api.calls)],
    })
    expect(api.calls[2]?.json).toEqual({ prefixes: [OLD_B] })
  })

  it('update com erro de rede (pode ter sido aplicado): não remove nenhum arquivo', async () => {
    const api = backend({ patch: 'network-error' })
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [jpg()],
      removedPaths: [OLD_A],
    })
    expect(result).toMatchObject({ ok: false, reason: 'network' })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('update com 502 sem código conhecido: não remove nenhum arquivo', async () => {
    const api = backend({ patch: { status: 502, body: { message: 'bad gateway' } } })
    await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [jpg()],
      removedPaths: [],
    })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('update recusado: remove só as fotos novas e preserva as antigas', async () => {
    const api = backend({ patch: REFUSED })
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [jpg()],
      removedPaths: [OLD_A],
    })
    expect(result).toMatchObject({ ok: false, reason: 'server', code: 'not_allowed' })
    const removals = api.calls.filter(isRemove)
    expect(removals).toHaveLength(1)
    expect(removals[0]?.json).toEqual({ prefixes: uploadedPaths(api.calls) })
  })

  it('update com falha ao remover: nenhum arquivo é apagado', async () => {
    const api = backend({ patch: REFUSED })
    await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [],
      removedPaths: [OLD_A],
    })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('falha na limpeza dos removidos não vira erro', async () => {
    const api = backend({ remove: { status: 500, body: { message: 'x' } } })
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [],
      removedPaths: [OLD_A],
    })
    expect(result).toEqual({ ok: true, failedPhotos: [] })
  })

  it('upload que falha é informado e a entrada segue com o que subiu', async () => {
    const api = backend({ uploads: [{ status: 400, body: { message: 'x' } }] })
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [jpg('nova.jpg')],
      removedPaths: [],
    })
    expect(result).toEqual({ ok: true, failedPhotos: ['nova.jpg'] })
    expect(api.calls.find((call) => call.method === 'PATCH')?.json).toEqual({
      ...INPUT,
      photo_paths: [OLD_A, OLD_B],
    })
  })

  it('0 linhas afetadas (sem permissão) é reportado', async () => {
    const api = backend({ patch: { status: 200, body: [] } })
    const result = await updateJournalEntry(testClient(api.fetch), TRIP, entry, {
      input: INPUT,
      files: [],
      removedPaths: [],
    })
    expect(result).toMatchObject({ ok: false, code: 'not_allowed_or_missing' })
  })

  it('passar de 6 fotos é recusado antes de qualquer chamada', async () => {
    const api = backend()
    const result = await updateJournalEntry(
      testClient(api.fetch),
      TRIP,
      { id: ENTRY, photoPaths: [OLD_A, OLD_B, 'c', 'd', 'e'] },
      { input: INPUT, files: [jpg(), jpg()], removedPaths: [] },
    )
    expect(result).toMatchObject({ ok: false, code: 'invalid_data' })
    expect(api.calls).toHaveLength(0)
  })
})

describe('deleteJournalEntry', () => {
  it('lista a pasta, apaga a linha e remove todos os arquivos, nessa ordem', async () => {
    const api = backend({
      list: { status: 200, body: [{ name: 'a.jpg' }, { name: 'b.png' }] },
    })
    const result = await deleteJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      photoPaths: [],
    })

    expect(result).toEqual({ ok: true })
    expect(api.routes()).toEqual([
      'POST /storage/v1/object/list/trip-journal',
      `DELETE ${REST}`,
      `DELETE ${OBJECTS}`,
    ])
    expect(api.calls[0]?.json).toMatchObject({ prefix: `${TRIP}/${ENTRY}` })
    expect(api.calls[2]?.json).toEqual({
      prefixes: [`${TRIP}/${ENTRY}/a.jpg`, `${TRIP}/${ENTRY}/b.png`],
    })
  })

  it('pasta vazia: não chama a remoção do Storage', async () => {
    const api = backend()
    expect(
      await deleteJournalEntry(testClient(api.fetch), TRIP, { id: ENTRY, photoPaths: [] }),
    ).toEqual({ ok: true })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('falha na limpeza não vira erro para o usuário', async () => {
    const api = backend({
      list: { status: 200, body: [{ name: 'a.jpg' }] },
      remove: { status: 500, body: { message: 'x' } },
    })
    expect(
      await deleteJournalEntry(testClient(api.fetch), TRIP, { id: ENTRY, photoPaths: [] }),
    ).toEqual({ ok: true })
  })

  it('falha ao listar a pasta: apaga a linha mesmo assim', async () => {
    const api = backend({ list: 'network-error' })
    expect(
      await deleteJournalEntry(testClient(api.fetch), TRIP, { id: ENTRY, photoPaths: [] }),
    ).toEqual({ ok: true })
    expect(api.routes()).toContain(`DELETE ${REST}`)
  })

  it('falha ao listar a pasta: ainda remove as fotos conhecidas da entrada', async () => {
    const known = [`${TRIP}/${ENTRY}/x.jpg`, `${TRIP}/${ENTRY}/y.png`]
    for (const list of ['network-error', { status: 500, body: { message: 'x' } }] as const) {
      const api = backend({ list })
      const result = await deleteJournalEntry(testClient(api.fetch), TRIP, {
        id: ENTRY,
        photoPaths: known,
      })
      expect(result).toEqual({ ok: true })
      expect(api.calls.find(isRemove)?.json).toEqual({ prefixes: known })
    }
  })

  it('listagem com sucesso vale mais que a lista da entrada', async () => {
    const api = backend({ list: { status: 200, body: [{ name: 'z.jpg' }] } })
    await deleteJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      photoPaths: [`${TRIP}/${ENTRY}/x.jpg`],
    })
    expect(api.calls.find(isRemove)?.json).toEqual({ prefixes: [`${TRIP}/${ENTRY}/z.jpg`] })
  })

  it('0 linhas apagadas (sem permissão): erro e nenhum arquivo removido', async () => {
    const api = backend({
      list: { status: 200, body: [{ name: 'a.jpg' }] },
      deleteRow: { status: 200, body: [] },
    })
    const result = await deleteJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      photoPaths: [],
    })
    expect(result).toMatchObject({ ok: false, code: 'not_allowed_or_missing' })
    expect(api.calls.some(isRemove)).toBe(false)
  })

  it('erro de rede ao apagar a linha: erro e nenhum arquivo removido', async () => {
    const api = backend({
      list: { status: 200, body: [{ name: 'a.jpg' }] },
      deleteRow: 'network-error',
    })
    const result = await deleteJournalEntry(testClient(api.fetch), TRIP, {
      id: ENTRY,
      photoPaths: [],
    })
    expect(result).toMatchObject({ ok: false, reason: 'network' })
    expect(api.calls.some(isRemove)).toBe(false)
  })
})

describe('signJournalPhotoUrls', () => {
  it('assina em lote, sem repetir caminhos', async () => {
    const api = scriptedFetch((call): ScriptedReply => {
      if (call.path === '/storage/v1/object/sign/trip-journal') {
        return {
          status: 200,
          body: [
            { error: null, path: 'a', signedURL: '/object/sign/trip-journal/a?token=1' },
            { error: 'not found', path: 'b', signedURL: null },
          ],
        }
      }
      return undefined
    })
    const urls = await signJournalPhotoUrls(testClient(api.fetch), ['a', 'b', 'a'])
    expect(api.calls).toHaveLength(1)
    expect(api.calls[0]?.json).toEqual({ expiresIn: 3600, paths: ['a', 'b'] })
    expect(urls.get('a')).toMatch(/\/object\/sign\/trip-journal\/a\?token=1$/)
    expect(urls.get('b')).toBeNull()
  })

  it('falha total: todos os caminhos ficam null, sem lançar', async () => {
    const api = scriptedFetch(() => 'network-error')
    const urls = await signJournalPhotoUrls(testClient(api.fetch), ['a'])
    expect(urls.get('a')).toBeNull()
  })

  it('sem caminhos, não chama o servidor', async () => {
    const api = scriptedFetch(() => undefined)
    expect((await signJournalPhotoUrls(testClient(api.fetch), [])).size).toBe(0)
    expect(api.calls).toHaveLength(0)
  })
})

describe('fetchJournalEntry', () => {
  const row = {
    id: ENTRY,
    trip_id: TRIP,
    day: '2026-11-17',
    title: null,
    body: 'x',
    photo_paths: [],
    created_by: 'u1',
    created_at: '2026-11-17T10:00:00Z',
  }

  it('busca pela chave e mapeia a linha', async () => {
    const api = scriptedFetch((): ScriptedReply => ({ status: 200, body: [row] }))
    const entry = await fetchJournalEntry(testClient(api.fetch), TRIP, ENTRY)
    expect(entry?.id).toBe(ENTRY)
    expect(api.calls[0]?.search).toContain(`id=eq.${ENTRY}`)
    expect(api.calls[0]?.search).toContain(`trip_id=eq.${TRIP}`)
  })

  it('sem linha: null', async () => {
    const api = scriptedFetch((): ScriptedReply => ({ status: 200, body: [] }))
    expect(await fetchJournalEntry(testClient(api.fetch), TRIP, ENTRY)).toBeNull()
  })

  it('id que não é uuid (22P02): null', async () => {
    const api = scriptedFetch((): ScriptedReply => ({
      status: 400,
      body: { code: '22P02', message: 'invalid uuid' },
    }))
    expect(await fetchJournalEntry(testClient(api.fetch), TRIP, 'lixo')).toBeNull()
  })

  it('outra falha de leitura lança', async () => {
    const api = scriptedFetch((): ScriptedReply => ({ status: 500, body: { message: 'x' } }))
    await expect(fetchJournalEntry(testClient(api.fetch), TRIP, ENTRY)).rejects.toThrow(
      'Falha ao buscar a entrada do diário',
    )
  })
})

describe('fetchJournalSnapshot', () => {
  it('traz entradas, nomes dos membros e o papel do usuário', async () => {
    const api = scriptedFetch((call): ScriptedReply => {
      if (call.path === REST) {
        return {
          status: 200,
          body: [
            {
              id: ENTRY,
              trip_id: TRIP,
              day: '2026-11-17',
              title: null,
              body: 'x',
              photo_paths: [],
              created_by: 'u1',
              created_at: '2026-11-17T10:00:00Z',
            },
          ],
        }
      }
      if (call.path === '/rest/v1/trip_members') {
        return {
          status: 200,
          body: [
            {
              user_id: 'u1',
              role: 'viewer',
              joined_at: '2026-11-01T00:00:00Z',
              profiles: { display_name: 'Ana' },
            },
          ],
        }
      }
      return undefined
    })
    const snapshot = await fetchJournalSnapshot(testClient(api.fetch), TRIP, 'u1')
    expect(snapshot.entries.map((entry) => entry.id)).toEqual([ENTRY])
    expect(snapshot.authorNames.get('u1')).toBe('Ana')
    expect(snapshot.myRole).toBe('viewer')
  })

  it('lê explicitamente até o limite do banco (range 0-999), sem depender do padrão do servidor', async () => {
    const api = scriptedFetch((): ScriptedReply => ({ status: 200, body: [] }))
    await fetchJournalSnapshot(testClient(api.fetch), TRIP, 'u1')
    const list = api.calls.find((call) => call.path === REST)
    expect(list?.search).toContain('offset=0')
    expect(list?.search).toContain('limit=1000')
  })

  it('lança quando a leitura falha', async () => {
    const api = scriptedFetch((call): ScriptedReply =>
      call.path === REST ? { status: 500, body: { message: 'x' } } : { status: 200, body: [] },
    )
    await expect(fetchJournalSnapshot(testClient(api.fetch), TRIP, 'u1')).rejects.toThrow(
      'Falha ao buscar o diário',
    )
  })
})
