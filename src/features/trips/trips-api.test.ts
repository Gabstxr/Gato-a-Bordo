import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { calledRoutes, fakeFetch, type FakeRoute } from '@/test/fake-fetch'
import { testClient } from '@/test/fake-auth'

import type { TripFormValues } from './trip-form-schema'
import { createTrip } from './trips-api'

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
  return new File(['imagem'], 'capa.webp', { type: 'image/webp' })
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
    const result = await createTrip(testClient(fetch), VALUES, null)

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
    const body: unknown = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))
    expect(body).toEqual({
      title: 'Férias',
      destination: 'Lisboa',
      start_date: '2027-07-01',
      end_date: '2027-07-10',
      currency: 'EUR',
      budget_cents: 450000,
    })
  })

  it('com capa do Unsplash: grava cover_url e o crédito no insert, sem usar o Storage', async () => {
    const fetch = fakeFetch([INSERT_OK])
    const result = await createTrip(testClient(fetch), VALUES, {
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
    const result = await createTrip(testClient(fetch), VALUES, { kind: 'file', file: cover() })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: false })
    expect(calledRoutes(fetch)).toEqual([
      'POST /rest/v1/trips',
      `POST /storage/v1/object/trip-covers/${TRIP_ID}/cover.webp`,
      'PATCH /rest/v1/trips',
    ])
    const update: unknown = JSON.parse(String(fetch.mock.calls[2]?.[1]?.body))
    expect(update).toEqual({ cover_path: `${TRIP_ID}/cover.webp` })
  })

  it('insert recusado pelo servidor: falha do tipo "server", sem enviar capa', async () => {
    const fetch = fakeFetch([
      {
        method: 'POST',
        path: '/rest/v1/trips',
        respond: { status: 400, body: { code: '23514', message: 'check violation' } },
      },
    ])
    const result = await createTrip(testClient(fetch), VALUES, { kind: 'file', file: cover() })

    expect(result).toEqual({ ok: false, reason: 'server' })
    expect(calledRoutes(fetch)).toEqual(['POST /rest/v1/trips'])
  })

  it('insert sem resposta (rede): falha do tipo "network"', async () => {
    const fetch = fakeFetch([{ method: 'POST', path: '/rest/v1/trips', respond: 'network-error' }])
    const result = await createTrip(testClient(fetch), VALUES, null)

    expect(result).toEqual({ ok: false, reason: 'network' })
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
    const result = await createTrip(testClient(fetch), VALUES, { kind: 'file', file: cover() })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: true })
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
    const result = await createTrip(testClient(fetch), VALUES, { kind: 'file', file: cover() })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: true })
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
    const result = await createTrip(testClient(fetch), VALUES, { kind: 'file', file: cover() })

    expect(result).toEqual({ ok: true, tripId: TRIP_ID, coverUploadFailed: true })
  })
})
