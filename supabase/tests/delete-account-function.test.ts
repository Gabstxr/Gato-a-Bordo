// @vitest-environment node
/**
 * Regras da Edge Function delete-account (handler sem Deno, com dependências falsas).
 * O banco (trigger on_auth_user_deleted) é testado em delete-account.test.ts.
 */
import { describe, expect, it, vi } from 'vitest'

import { createCancelSubscription } from '../functions/delete-account/cancel-subscription.ts'
import {
  handleDeleteAccount,
  type AuthUser,
  type DeleteAccountDeps,
} from '../functions/delete-account/handler.ts'

const ME: AuthUser = { id: 'user-me', email: 'eu@example.test' }

function fakeDeps(overrides: Partial<DeleteAccountDeps> = {}) {
  const deps = {
    getUser: vi.fn(async (token: string) => (token === 'token-me' ? ME : null)),
    verifyPassword: vi.fn(async (_email: string, password: string) =>
      password === 'senha-certa' ? ('ok' as const) : ('wrong' as const),
    ),
    cancelSubscription: vi.fn(async (_token: string) => {}),
    listOwnedTripIds: vi.fn(async () => ['trip-shared', 'trip-solo']),
    deleteUser: vi.fn(async () => {}),
    listExistingTripIds: vi.fn(async () => ['trip-shared']),
    removeTripFiles: vi.fn(async () => {}),
    logError: vi.fn(),
    ...overrides,
  }
  return deps satisfies DeleteAccountDeps
}

function request(
  body: unknown = { password: 'senha-certa' },
  { token = 'token-me', method = 'POST' }: { token?: string | null; method?: string } = {},
) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token !== null) headers.set('Authorization', `Bearer ${token}`)
  return new Request('https://example.test/functions/v1/delete-account', {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  })
}

async function call(req: Request, deps: DeleteAccountDeps) {
  const response = await handleDeleteAccount(req, deps)
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

describe('handleDeleteAccount', () => {
  it('exclui só o usuário do token e apaga os arquivos das viagens que sumiram', async () => {
    const deps = fakeDeps()
    // Um id no corpo é ignorado: o usuário vem do token.
    const result = await call(request({ password: 'senha-certa', user_id: 'outra' }), deps)

    expect(result).toEqual({ status: 200, body: { deleted: true } })
    expect(deps.verifyPassword).toHaveBeenCalledWith(ME.email, 'senha-certa')
    expect(deps.deleteUser).toHaveBeenCalledExactlyOnceWith(ME.id)
    expect(deps.listExistingTripIds).toHaveBeenCalledWith(['trip-shared', 'trip-solo'])
    expect(deps.removeTripFiles).toHaveBeenCalledExactlyOnceWith('trip-solo')
  })

  it('sem token ou com token inválido: 401 e nada é apagado', async () => {
    for (const token of [null, 'token-de-outro']) {
      const deps = fakeDeps()
      expect(await call(request(undefined, { token }), deps)).toEqual({
        status: 401,
        body: { error: 'not_authenticated' },
      })
      expect(deps.deleteUser).not.toHaveBeenCalled()
    }
  })

  it('senha errada: 403 e nada é apagado', async () => {
    const deps = fakeDeps()
    expect(await call(request({ password: 'errada' }), deps)).toEqual({
      status: 403,
      body: { error: 'wrong_password' },
    })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('limite de tentativas do Auth: 429 e nada é apagado', async () => {
    const deps = fakeDeps({ verifyPassword: vi.fn(async () => 'rate_limited' as const) })
    expect(await call(request(), deps)).toEqual({
      status: 429,
      body: { error: 'too_many_attempts' },
    })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('corpo sem senha: 400', async () => {
    for (const body of [{}, { password: '' }, { password: 123 }, 'texto']) {
      const deps = fakeDeps()
      expect(await call(request(body), deps)).toEqual({
        status: 400,
        body: { error: 'invalid_request' },
      })
      expect(deps.deleteUser).not.toHaveBeenCalled()
    }
  })

  it('falha ao conferir a senha ou ao apagar: 500', async () => {
    const passwordError = fakeDeps({ verifyPassword: vi.fn(async () => 'error' as const) })
    expect((await call(request(), passwordError)).status).toBe(500)
    expect(passwordError.deleteUser).not.toHaveBeenCalled()

    const deleteError = fakeDeps({
      deleteUser: vi.fn(async () => {
        throw new Error('auth fora do ar')
      }),
    })
    expect(await call(request(), deleteError)).toEqual({
      status: 500,
      body: { error: 'server_error' },
    })
    expect(deleteError.removeTripFiles).not.toHaveBeenCalled()
    expect(deleteError.logError).toHaveBeenCalledWith('delete-account', expect.any(Error))
  })

  it('falha no Storage depois de excluir: 200 e o erro vai para o log', async () => {
    const deps = fakeDeps({
      removeTripFiles: vi.fn(async () => {
        throw new Error('storage fora do ar')
      }),
    })
    expect(await call(request(), deps)).toEqual({ status: 200, body: { deleted: true } })
    expect(deps.logError).toHaveBeenCalledWith('remove-trip-files', expect.any(Error))
  })

  it('OPTIONS responde ao preflight de CORS; GET é recusado', async () => {
    const deps = fakeDeps()
    const preflight = await handleDeleteAccount(request(undefined, { method: 'OPTIONS' }), deps)
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Headers')).toContain('authorization')
    expect((await call(request(undefined, { method: 'GET' }), deps)).status).toBe(405)
    expect(deps.getUser).not.toHaveBeenCalled()
  })
})

describe('assinatura na Central de cobrança', () => {
  it('cancela com o login da pessoa, depois da senha e antes de apagar', async () => {
    const steps: string[] = []
    const deps = fakeDeps({
      cancelSubscription: async (token) => void steps.push(`cancela ${token}`),
      deleteUser: async (id) => void steps.push(`apaga ${id}`),
    })
    await call(request(), deps)
    expect(steps).toEqual(['cancela token-me', `apaga ${ME.id}`])
  })

  it('não cancelou: a conta fica', async () => {
    const deps = fakeDeps({
      cancelSubscription: vi.fn(async () => {
        throw new Error('Central respondeu 500')
      }),
    })
    expect(await call(request(), deps)).toEqual({
      status: 502,
      body: { error: 'subscription_not_canceled' },
    })
    expect(deps.deleteUser).not.toHaveBeenCalled()
  })

  it('senha errada não cancela nada', async () => {
    const deps = fakeDeps()
    await call(request({ password: 'errada' }), deps)
    expect(deps.cancelSubscription).not.toHaveBeenCalled()
  })

  it('chama a Central; com a cobrança desligada, não chama ninguém', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response('{}'))
    await createCancelSubscription('https://central.test/billing/gato-a-bordo/', fetchFn)('t1')
    expect(fetchFn).toHaveBeenCalledExactlyOnceWith(
      'https://central.test/billing/gato-a-bordo/cancel',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer t1' }),
      }),
    )
    await createCancelSubscription(undefined, fetchFn)('t1')
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('resposta diferente de 200 é falha', async () => {
    const cancel = createCancelSubscription(
      'https://central.test',
      async () => new Response(null, { status: 401 }),
    )
    await expect(cancel('t1')).rejects.toThrow('401')
  })
})
