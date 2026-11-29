import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { imageFile } from '@/test/fake-image'
import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'
import { testClient } from '@/test/fake-auth'

import type { TripFormValues } from './trip-form-schema'
import { createTrip, deleteTrip, updateTrip } from './trips-api'

const TRIP_ID = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

const VALUES: TripFormValues = {
  title: 'Férias',
  destination: 'Lisboa',
  startDate: '2027-07-01',
  endDate: '2027-07-10',
  currency: 'EUR',
  budgetCents: 450000,
}

const TRIP_ROW = {
  id: TRIP_ID,
  title: 'Férias',
  destination: 'Lisboa',
  start_date: '2027-07-01',
  end_date: '2027-07-10',
  currency: 'EUR',
  budget_cents: 450000,
  cover_path: null,
  cover_url: null,
  cover_credit_name: null,
  cover_credit_url: null,
  created_by: '00000000-0000-4000-8000-000000000001',
  created_at: '2026-11-24T10:00:00Z',
  updated_at: '2026-11-24T10:00:00Z',
}

const INSERT_OK: FakeRoute = {
  method: 'POST',
  path: '/rest/v1/trips',
  respond: { status: 201, body: TRIP_ROW },
}
const UPLOAD_OK: FakeRoute = {
  method: 'POST',
  path: `/storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
  respond: { status: 200, body: { Key: `trip-covers/${TRIP_ID}/cover.webp` } },
}
const UPDATE_OK: FakeRoute = { method: 'PATCH', path: '/rest/v1/trips', respond: { status: 204 } }
const REMOVE_OK: FakeRoute = {
  method: 'DELETE',
  path: '/storage/v1/object/trip-covers',
  respond: { status: 200, body: [] },
}

function cover(): File {
  return imageFile('capa.webp', 'image/webp')
}

beforeEach(() => {
  // reportError escreve no console em desenvolvimento; aqui só verificamos o resultado.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createTrip', () => {
  it('cria a viagem sem capa enviando só as colunas permitidas', async () => {
    const fetch = fakeFetch([INSERT_OK])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, null)

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
    const body: unknown = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
    expect(body).toEqual({
      id: TRIP_ID,
      title: 'Férias',
      destination: 'Lisboa',
      start_date: '2027-07-01',
      end_date: '2027-07-10',
      currency: 'EUR',
      budget_cents: 450000,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
  })

  it('com capa do Unsplash: grava cover_url e o crédito no insert, sem usar o Storage', async () => {
    const fetch = fakeFetch([INSERT_OK])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'unsplash',
      photo: {
        id: 'abc',
        description: 'Praia',
        imageUrl: 'https://images.unsplash.com/photo-1?w=1080&q=80',
        thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
        photographerName: 'Ana Souza',
        photographerUrl: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
        downloadLocation: 'https://api.unsplash.com/photos/abc/download',
      },
    })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
    const body: unknown = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
    expect(body).toMatchObject({
      cover_url: 'https://images.unsplash.com/photo-1?w=1080&q=80',
      cover_credit_name: 'Ana Souza',
      cover_credit_url: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
    })
    expect(body).not.toHaveProperty('cover_path')
  })

  it('com capa: envia para <id>/cover.<ext> e grava cover_path', async () => {
    const fetch = fakeFetch([INSERT_OK, UPLOAD_OK, UPDATE_OK])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual([
      'POST /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
      'PATCH /rest/v1/trips',
    ])
    const update: unknown = JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))
    expect(update).toEqual({
      cover_path: `${TRIP_ID}/cover.webp`,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
  })

  it('insert recusado pelo servidor: falha do tipo "server", sem enviar capa', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: '/rest/v1/trips',
        respond: { status: 400, body: { code: '23514', message: 'check violation' } },
      },
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })

    expect(result).toEqual({ ok: false, reason: 'server' })
    expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
  })

  it('too_many_trips: devolve o código para a tela explicar', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: '/rest/v1/trips',
        respond: { status: 400, body: { code: 'P0001', message: 'too_many_trips' } },
      },
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, null)
    expect(result).toEqual({ ok: false, reason: 'server', code: 'too_many_trips' })
  })

  it('capa com conteúdo que não é imagem: a viagem NÃO é criada e nada vai ao servidor', async () => {
    const fetch = fakeFetch([INSERT_OK, UPLOAD_OK, UPDATE_OK])
    const fake = new File(['<html>'], 'capa.webp', { type: 'image/webp' })
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: fake,
    })
    expect(result).toEqual({ ok: false, reason: 'cover_rejected', cover: 'type_mismatch' })
    expect(calledRoutes(fetch)).toEqual([])
  })

  it('capa que fica maior que 5 MB depois de preparada: viagem não criada (too_large)', async () => {
    vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockResolvedValue(
      new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/webp' }),
    )
    const fetch = fakeFetch([INSERT_OK])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })
    expect(result).toEqual({ ok: false, reason: 'cover_rejected', cover: 'too_large' })
    expect(calledRoutes(fetch)).toEqual([])
  })

  it('capa que não pode ser recodificada: viagem não criada (reencode_failed)', async () => {
    vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockRejectedValue(new Error('x'))
    const fetch = fakeFetch([INSERT_OK])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })
    expect(result).toEqual({ ok: false, reason: 'cover_rejected', cover: 'reencode_failed' })
    expect(calledRoutes(fetch)).toEqual([])
  })

  it('navegador sem encoder de WebP: a capa sai em JPEG e o caminho usa .jpg', async () => {
    vi.spyOn(OffscreenCanvas.prototype, 'convertToBlob').mockImplementation(({ type } = {}) =>
      Promise.resolve(new Blob(['x'], { type: type === 'image/webp' ? 'image/png' : type })),
    )
    const fetch = fakeFetch([
      INSERT_OK,
      {
        method: 'POST',
        path: `/storage/v1/object/trip-covers/${TRIP_ID}/cover.jpg`,
        respond: { status: 200, body: { Key: `trip-covers/${TRIP_ID}/cover.jpg` } },
      },
      UPDATE_OK,
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })
    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual([
      'POST /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${TRIP_ID}/cover.jpg`,
      'PATCH /rest/v1/trips',
    ])
    const update: unknown = JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))
    expect(update).toEqual({
      cover_path: `${TRIP_ID}/cover.jpg`,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
  })

  it.each([
    ['com o código no texto', 'too_many_cover_uploads'],
    ['como o Storage real devolve', 'database error, code: P0001'],
  ])('too_many_cover_uploads no Storage vira motivo próprio (%s)', async (_label, message) => {
    const fetch = fakeFetch([
      INSERT_OK,
      {
        method: 'POST',
        path: `/storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
        respond: { status: 400, body: { statusCode: '500', error: 'Internal', message } },
      },
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })
    expect(result).toMatchObject({
      coverUploadFailed: true,
      coverFailure: 'too_many_cover_uploads',
    })
  })

  it('insert sem resposta (rede): falha do tipo "network"', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: '/rest/v1/trips', respond: 'network-error' }])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, null)

    expect(result).toEqual({ ok: false, reason: 'network' })
  })

  describe('reenvio com o mesmo id', () => {
    const PKEY_CONFLICT: FakeRoute = {
      method: 'POST',
      path: '/rest/v1/trips',
      respond: {
        status: 409,
        body: {
          code: '23505',
          message: 'duplicate key value violates unique constraint "trips_pkey"',
        },
      },
    }

    function bodyOf(fetch: ReturnType<typeof fakeFetch>, call: number): unknown {
      return JSON.parse(String(fetch.mock.calls[call]?.[1]?.body))
    }

    it('timeout e reenvio: o 23505 na pkey conta como "já criada" e regrava os campos', async () => {
      const first = fakeFetch([
        { method: 'POST', path: '/rest/v1/trips', respond: 'network-error' },
      ])
      expect(await createTrip(testClient(first), TRIP_ID, VALUES, null)).toEqual({
        ok: false,
        reason: 'network',
      })

      const second = fakeFetch([
        PKEY_CONFLICT,
        {
          method: 'PATCH',
          path: '/rest/v1/trips',
          respond: { status: 200, body: [{ id: TRIP_ID }] },
        },
      ])
      const edited = { ...VALUES, title: 'Férias em Lisboa' }
      const result = await createTrip(testClient(second), TRIP_ID, edited, null)

      expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
      expect(calledRoutes(second)).toEqual(['POST /rest/v1/trips', 'PATCH /rest/v1/trips'])
      expect(bodyOf(first, 0)).toMatchObject({ id: TRIP_ID })
      expect(bodyOf(second, 0)).toMatchObject({ id: TRIP_ID })
      const patchUrl = new URL(String(second.mock.calls[1]?.[0]))
      expect(patchUrl.searchParams.get('id')).toBe(`eq.${TRIP_ID}`)
      expect(bodyOf(second, 1)).toEqual({
        title: 'Férias em Lisboa',
        destination: 'Lisboa',
        start_date: '2027-07-01',
        end_date: '2027-07-10',
        currency: 'EUR',
        budget_cents: 450000,
        cover_url: null,
        cover_credit_name: null,
        cover_credit_url: null,
      })
    })

    it('reenvio com capa de arquivo: segue para o envio da capa', async () => {
      const fetch = fakeFetch([
        PKEY_CONFLICT,
        UPLOAD_OK,
        {
          method: 'PATCH',
          path: '/rest/v1/trips',
          respond: { status: 200, body: [{ id: TRIP_ID }] },
        },
      ])
      const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
        kind: 'file',
        file: cover(),
      })

      expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
      expect(calledRoutes(fetch)).toEqual([
        'POST /rest/v1/trips',
        'PATCH /rest/v1/trips',
        `POST /storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
        'PATCH /rest/v1/trips',
      ])
    })

    it('id já usado por viagem que o usuário não vê: falha "server", sem capa', async () => {
      const fetch = fakeFetch([
        PKEY_CONFLICT,
        { method: 'PATCH', path: '/rest/v1/trips', respond: { status: 200, body: [] } },
      ])
      const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
        kind: 'file',
        file: cover(),
      })

      expect(result).toEqual({ ok: false, reason: 'server' })
      expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips', 'PATCH /rest/v1/trips'])
    })

    it('23505 em outra constraint: falha "server", sem regravar', async () => {
      const fetch = fakeFetch([
        {
          method: 'POST',
          path: '/rest/v1/trips',
          respond: {
            status: 409,
            body: { code: '23505', message: 'violates unique constraint "outra"' },
          },
        },
      ])
      const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, null)

      expect(result).toEqual({ ok: false, reason: 'server' })
      expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
    })
  })

  it('upload da capa falha: viagem criada com aviso, sem update', async () => {
    const fetch = fakeFetch([
      INSERT_OK,
      {
        method: 'POST',
        path: '/storage/v1/object/trip-covers',
        respond: { status: 403, body: { statusCode: '403', error: 'Unauthorized', message: 'x' } },
      },
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })

    expect(result).toEqual({
      ok: true,
      tripId: TRIP_ID,
      coverUploadFailed: true,
      coverFailure: 'failed',
    })
    expect(calledRoutes(fetch)).not.toContain('PATCH /rest/v1/trips')
  })

  it('update de cover_path falha depois do upload: remove o objeto enviado', async () => {
    const fetch = fakeFetch([
      INSERT_OK,
      UPLOAD_OK,
      {
        method: 'PATCH',
        path: '/rest/v1/trips',
        respond: { status: 403, body: { code: '42501', message: 'permission denied' } },
      },
      REMOVE_OK,
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })

    expect(result).toEqual({
      ok: true,
      tripId: TRIP_ID,
      coverUploadFailed: true,
      coverFailure: 'failed',
    })
    expect(calledRoutes(fetch)).toEqual([
      'POST /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
      'PATCH /rest/v1/trips',
      'DELETE /storage/v1/object/trip-covers',
    ])
    const removal: unknown = JSON.parse(String(fetch.mock.calls[3]?.[1]?.body))
    expect(removal).toEqual({ prefixes: [`${TRIP_ID}/cover.webp`] })
  })

  it('se a remoção também falhar, não quebra e mantém o aviso', async () => {
    const fetch = fakeFetch([
      INSERT_OK,
      UPLOAD_OK,
      { method: 'PATCH', path: '/rest/v1/trips', respond: 'network-error' },
      { method: 'DELETE', path: '/storage/v1/object/trip-covers', respond: 'network-error' },
    ])
    const result = await createTrip(testClient(fetch), TRIP_ID, VALUES, {
      kind: 'file',
      file: cover(),
    })

    expect(result).toEqual({
      ok: true,
      tripId: TRIP_ID,
      coverUploadFailed: true,
      coverFailure: 'failed',
    })
  })
})

const SAVED: FakeRoute = {
  method: 'PATCH',
  path: '/rest/v1/trips',
  respond: { status: 200, body: [{ id: TRIP_ID }] },
}
const OLD_STORAGE = {
  kind: 'storage',
  url: 'https://cdn.example/old.webp',
  path: `${TRIP_ID}/cover.webp`,
} as const
const PHOTO = {
  id: 'abc',
  description: 'Praia',
  imageUrl: 'https://images.unsplash.com/photo-1?w=1080&q=80',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  photographerName: 'Ana Souza',
  photographerUrl: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
  downloadLocation: 'https://api.unsplash.com/photos/abc/download',
}

function bodyOf(fetch: ReturnType<typeof fakeFetch>, call: number): unknown {
  return JSON.parse(String(fetch.mock.calls[call]?.[1]?.body))
}

describe('updateTrip', () => {
  it('mantendo a capa: grava só os campos editáveis', async () => {
    const fetch = fakeFetch([SAVED])
    const result = await updateTrip(testClient(fetch), { id: TRIP_ID }, VALUES, { kind: 'keep' })

    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual(['PATCH /rest/v1/trips'])
    expect(bodyOf(fetch, 0)).toEqual({
      title: 'Férias',
      destination: 'Lisboa',
      start_date: '2027-07-01',
      end_date: '2027-07-10',
      currency: 'EUR',
      budget_cents: 450000,
    })
  })

  it('moeda travada pelo banco: devolve currency_locked', async () => {
    const fetch = fakeFetch([
      {
        method: 'PATCH',
        path: '/rest/v1/trips',
        respond: { status: 400, body: { code: 'P0001', message: 'currency_locked' } },
      },
    ])
    const result = await updateTrip(testClient(fetch), { id: TRIP_ID }, VALUES, { kind: 'keep' })
    expect(result).toEqual({ ok: false, reason: 'server', code: 'currency_locked' })
  })

  it('RLS esconde a linha (não é mais editor): falha "server"', async () => {
    const fetch = fakeFetch([
      { method: 'PATCH', path: '/rest/v1/trips', respond: { status: 200, body: [] } },
    ])
    const result = await updateTrip(testClient(fetch), { id: TRIP_ID }, VALUES, { kind: 'keep' })
    expect(result).toEqual({ ok: false, reason: 'server', code: 'not_editor' })
  })

  it('sem rede: falha "network"', async () => {
    const fetch = fakeFetch([{ method: 'PATCH', path: '/rest/v1/trips', respond: 'network-error' }])
    const result = await updateTrip(testClient(fetch), { id: TRIP_ID }, VALUES, { kind: 'keep' })
    expect(result).toEqual({ ok: false, reason: 'network' })
  })

  it('remover a capa enviada: limpa as colunas e apaga o arquivo antigo', async () => {
    const fetch = fakeFetch([SAVED, REMOVE_OK])
    const result = await updateTrip(
      testClient(fetch),
      { id: TRIP_ID, cover: OLD_STORAGE },
      VALUES,
      { kind: 'remove' },
    )

    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(bodyOf(fetch, 0)).toMatchObject({
      cover_path: null,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
    expect(calledRoutes(fetch)).toEqual([
      'PATCH /rest/v1/trips',
      'DELETE /storage/v1/object/trip-covers',
    ])
    expect(bodyOf(fetch, 1)).toEqual({ prefixes: [`${TRIP_ID}/cover.webp`] })
  })

  it('trocar por foto do Unsplash: grava URL e crédito e apaga o arquivo antigo', async () => {
    const fetch = fakeFetch([SAVED, REMOVE_OK])
    const result = await updateTrip(
      testClient(fetch),
      { id: TRIP_ID, cover: OLD_STORAGE },
      VALUES,
      { kind: 'replace', choice: { kind: 'unsplash', photo: PHOTO } },
    )

    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(bodyOf(fetch, 0)).toMatchObject({
      cover_path: null,
      cover_url: PHOTO.imageUrl,
      cover_credit_name: 'Ana Souza',
      cover_credit_url: PHOTO.photographerUrl,
    })
    expect(calledRoutes(fetch)).toEqual([
      'PATCH /rest/v1/trips',
      'DELETE /storage/v1/object/trip-covers',
    ])
  })

  it('capa do Unsplash removida: nada a apagar no Storage', async () => {
    const fetch = fakeFetch([SAVED])
    const result = await updateTrip(
      testClient(fetch),
      {
        id: TRIP_ID,
        cover: {
          kind: 'unsplash',
          url: PHOTO.imageUrl,
          credit: { name: 'Ana', url: PHOTO.photographerUrl },
        },
      },
      VALUES,
      { kind: 'remove' },
    )
    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual(['PATCH /rest/v1/trips'])
  })

  it('trocar por arquivo: envia com nome novo, liga e só então apaga o antigo', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
    const newPath = `${TRIP_ID}/cover-1700000000000.webp`
    const fetch = fakeFetch([
      SAVED,
      {
        method: 'POST',
        path: `/storage/v1/object/trip-covers/${newPath}`,
        respond: { status: 200, body: { Key: `trip-covers/${newPath}` } },
      },
      REMOVE_OK,
    ])
    const result = await updateTrip(
      testClient(fetch),
      { id: TRIP_ID, cover: OLD_STORAGE },
      VALUES,
      { kind: 'replace', choice: { kind: 'file', file: cover() } },
    )

    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual([
      'PATCH /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${newPath}`,
      'PATCH /rest/v1/trips',
      'DELETE /storage/v1/object/trip-covers',
    ])
    expect(bodyOf(fetch, 0)).not.toHaveProperty('cover_path')
    expect(bodyOf(fetch, 2)).toEqual({
      cover_path: newPath,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
    expect(bodyOf(fetch, 3)).toEqual({ prefixes: [`${TRIP_ID}/cover.webp`] })
  })

  it('capa do Unsplash trocada por arquivo: a ligação limpa cover_url e o crédito', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000)
    const newPath = `${TRIP_ID}/cover-1700000000000.webp`
    const fetch = fakeFetch([
      SAVED,
      {
        method: 'POST',
        path: `/storage/v1/object/trip-covers/${newPath}`,
        respond: { status: 200, body: { Key: `trip-covers/${newPath}` } },
      },
    ])
    const result = await updateTrip(
      testClient(fetch),
      {
        id: TRIP_ID,
        cover: {
          kind: 'unsplash',
          url: PHOTO.imageUrl,
          credit: { name: 'Ana', url: PHOTO.photographerUrl },
        },
      },
      VALUES,
      { kind: 'replace', choice: { kind: 'file', file: cover() } },
    )

    expect(result).toEqual({ ok: true, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual([
      'PATCH /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${newPath}`,
      'PATCH /rest/v1/trips',
    ])
    expect(bodyOf(fetch, 2)).toEqual({
      cover_path: newPath,
      cover_url: null,
      cover_credit_name: null,
      cover_credit_url: null,
    })
  })

  it('envio da nova capa falha: campos salvos, aviso, e a capa antiga fica', async () => {
    const fetch = fakeFetch([
      SAVED,
      { method: 'POST', path: '/storage/v1/object/trip-covers/', respond: 'network-error' },
      REMOVE_OK,
    ])
    const result = await updateTrip(
      testClient(fetch),
      { id: TRIP_ID, cover: OLD_STORAGE },
      VALUES,
      { kind: 'replace', choice: { kind: 'file', file: cover() } },
    )

    expect(result).toEqual({ ok: true, coverUploadFailed: true, coverFailure: 'failed' })
    expect(calledRoutes(fetch)).not.toContain('DELETE /storage/v1/object/trip-covers')
  })

  it('arquivo que não é imagem: nada vai ao servidor', async () => {
    const fetch = fakeFetch([SAVED])
    const fake = new File(['<html>'], 'capa.webp', { type: 'image/webp' })
    const result = await updateTrip(testClient(fetch), { id: TRIP_ID }, VALUES, {
      kind: 'replace',
      choice: { kind: 'file', file: fake },
    })
    expect(result).toMatchObject({ ok: false, reason: 'cover_rejected' })
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('deleteTrip', () => {
  const FUNCTION_PATH = '/functions/v1/delete-trip'

  it('200: ok e envia só o trip_id', async () => {
    const fetch = fakeFetch([
      { method: 'POST', path: FUNCTION_PATH, respond: { status: 200, body: { deleted: true } } },
    ])
    expect(await deleteTrip(testClient(fetch), TRIP_ID)).toEqual({ ok: true })
    expect(bodyOf(fetch, 0)).toEqual({ trip_id: TRIP_ID })
  })

  it.each([
    ['404 trip_not_found da função', 404, { error: 'trip_not_found' }, 'not_owner'],
    ['404 do gateway (função não publicada)', 404, { message: 'Function not found' }, 'server'],
    ['401 (sessão expirada)', 401, { error: 'not_authenticated' }, 'server'],
    ['500', 500, { error: 'server_error' }, 'server'],
  ])('%s', async (_label, status, body, reason) => {
    const fetch = fakeFetch([{ method: 'POST', path: FUNCTION_PATH, respond: { status, body } }])
    expect(await deleteTrip(testClient(fetch), TRIP_ID)).toEqual({ ok: false, reason })
  })

  it('sem rede: network', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: FUNCTION_PATH, respond: 'network-error' }])
    expect(await deleteTrip(testClient(fetch), TRIP_ID)).toEqual({ ok: false, reason: 'network' })
  })
})
