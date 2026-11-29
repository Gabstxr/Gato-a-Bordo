// @vitest-environment node
/**
 * Regras da Edge Function delete-trip (handler sem Deno, com dependências falsas). A
 * autorização do DELETE é a RLS de trips (`trips_delete_owner`), testada em rls.test.ts.
 */
import { describe, expect, it, vi } from 'vitest'

import { handleDeleteTrip, type DeleteTripDeps } from '../functions/delete-trip/handler.ts'

const TRIP = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'

function fakeDeps(overrides: Partial<DeleteTripDeps> = {}) {
  const background: Promise<void>[] = []
  const deps = {
    background,
    runAfterResponse: vi.fn((task: Promise<void>) => {
      background.push(task)
    }),
    getUserId: vi.fn(async (token: string) => (token === 'token-owner' ? 'user-owner' : null)),
    deleteTripAsUser: vi.fn(async () => true),
    removeTripFiles: vi.fn(async () => {}),
    logError: vi.fn(),
    ...overrides,
  }
  return deps satisfies DeleteTripDeps
}

function request(
  body: unknown = { trip_id: TRIP },
  { token = 'token-owner', method = 'POST' }: { token?: string | null; method?: string } = {},
) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token !== null) headers.set('Authorization', `Bearer ${token}`)
  return new Request('https://example.test/functions/v1/delete-trip', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
}

async function call(req: Request, deps: DeleteTripDeps & { background?: Promise<void>[] }) {
  const response = await handleDeleteTrip(req, deps)
  const body: unknown = await response.json()
  await Promise.all(deps.background ?? [])
  return { status: response.status, body }
}

describe('handleDeleteTrip', () => {
  it('apaga a viagem com o token do usuário e os arquivos depois da resposta', async () => {
    const order: string[] = []
    const deps = fakeDeps({
      deleteTripAsUser: vi.fn(async () => {
        order.push('delete')
        return true
      }),
      removeTripFiles: vi.fn(async () => {
        order.push('files')
      }),
    })
    const result = await call(request(), deps)

    expect(result).toEqual({ status: 200, body: { deleted: true } })
    expect(deps.deleteTripAsUser).toHaveBeenCalledExactlyOnceWith('token-owner', TRIP)
    expect(deps.removeTripFiles).toHaveBeenCalledExactlyOnceWith(TRIP)
    expect(order).toEqual(['delete', 'files'])
    expect(deps.runAfterResponse).toHaveBeenCalledTimes(1)
  })

  it('não owner (nenhuma linha apagada): 404 e nenhum arquivo é tocado', async () => {
    const deps = fakeDeps({ deleteTripAsUser: vi.fn(async () => false) })
    const result = await call(request(), deps)
    expect(result).toEqual({ status: 404, body: { error: 'trip_not_found' } })
    expect(deps.removeTripFiles).not.toHaveBeenCalled()
  })

  it('sem token ou com token inválido: 401', async () => {
    const deps = fakeDeps()
    expect((await call(request(undefined, { token: null }), deps)).status).toBe(401)
    expect((await call(request(undefined, { token: 'outro' }), deps)).status).toBe(401)
    expect(deps.deleteTripAsUser).not.toHaveBeenCalled()
  })

  it.each([
    ['sem trip_id', {}],
    ['trip_id que não é uuid', { trip_id: 'abc' }],
    ['trip_id numérico', { trip_id: 42 }],
  ])('corpo inválido (%s): 400', async (_label, body) => {
    const deps = fakeDeps()
    expect(await call(request(body), deps)).toEqual({
      status: 400,
      body: { error: 'invalid_request' },
    })
    expect(deps.deleteTripAsUser).not.toHaveBeenCalled()
  })

  it('falha ao apagar a viagem: 500 e nada de arquivos', async () => {
    const deps = fakeDeps({ deleteTripAsUser: vi.fn(async () => Promise.reject(new Error('x'))) })
    expect((await call(request(), deps)).status).toBe(500)
    expect(deps.removeTripFiles).not.toHaveBeenCalled()
    expect(deps.logError).toHaveBeenCalledWith('delete-trip', expect.any(Error))
  })

  it('falha ao apagar os arquivos: a viagem já foi, responde 200 e registra no log', async () => {
    const deps = fakeDeps({ removeTripFiles: vi.fn(async () => Promise.reject(new Error('s3'))) })
    expect(await call(request(), deps)).toEqual({ status: 200, body: { deleted: true } })
    expect(deps.logError).toHaveBeenCalledWith('remove-trip-files', expect.any(Error))
  })

  it('OPTIONS responde ao preflight; GET é recusado', async () => {
    const deps = fakeDeps()
    const preflight = await handleDeleteTrip(request(undefined, { method: 'OPTIONS' }), deps)
    expect(preflight.status).toBe(204)
    expect((await call(request(undefined, { method: 'GET' }), deps)).status).toBe(405)
  })
})
