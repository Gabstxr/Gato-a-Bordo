// @vitest-environment node
/** Edge Function billing-notice (handler sem Deno). O banco é testado em billing-access.test.ts. */
import { createHmac } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'

import {
  handleBillingNotice,
  type BillingNotice,
  type BillingNoticeDeps,
} from '../functions/billing-notice/handler.ts'

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'
const NOW = new Date('2027-01-10T12:00:00Z')
const USER = '00000000-0000-4000-8000-000000000001'

const notice = {
  app: 'gato-a-bordo',
  user_id: USER,
  version: 3,
  entitlement: { plan: 'anual', access_until: '2028-01-16T03:00:00+00:00' },
}

function fakeDeps(apply = vi.fn(async (_notice: BillingNotice) => true)) {
  return { secret: SECRET, now: () => NOW, apply, logError: vi.fn() } satisfies BillingNoticeDeps
}

function signed(
  payload: unknown = notice,
  { secret = SECRET, at = NOW, sent }: { secret?: string; at?: Date; sent?: string } = {},
) {
  const body = JSON.stringify(payload)
  const timestamp = String(Math.floor(at.getTime() / 1000))
  return new Request('https://app.test/functions/v1/billing-notice', {
    method: 'POST',
    headers: {
      'X-Billing-Timestamp': timestamp,
      'X-Billing-Signature': createHmac('sha256', secret)
        .update(`${timestamp}.${body}`)
        .digest('hex'),
    },
    body: sent ?? body,
  })
}

describe('handleBillingNotice', () => {
  it('aviso assinado é gravado', async () => {
    const deps = fakeDeps()
    const response = await handleBillingNotice(signed(), deps)
    expect(response.status).toBe(200)
    expect(deps.apply).toHaveBeenCalledExactlyOnceWith({
      userId: USER,
      version: 3,
      accessUntil: '2028-01-16T03:00:00+00:00',
    })
  })

  it('fim do acesso (nulo) também é gravado', async () => {
    const deps = fakeDeps()
    await handleBillingNotice(signed({ ...notice, entitlement: { access_until: null } }), deps)
    expect(deps.apply).toHaveBeenCalledWith({ userId: USER, version: 3, accessUntil: null })
  })

  it('aviso velho ou pessoa que saiu: 200, para a Central não insistir', async () => {
    const response = await handleBillingNotice(signed(), fakeDeps(vi.fn(async () => false)))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ applied: false })
  })

  it.each([
    ['outro segredo', () => signed(notice, { secret: 'outro' })],
    ['corpo trocado', () => signed(notice, { sent: JSON.stringify({ ...notice, version: 9 }) })],
    ['antigo', () => signed(notice, { at: new Date(NOW.getTime() - 6 * 60_000) })],
    ['do futuro', () => signed(notice, { at: new Date(NOW.getTime() + 6 * 60_000) })],
    ['sem assinatura', () => new Request('https://app.test', { method: 'POST', body: '{}' })],
  ])('recusa: %s', async (_name, request) => {
    const deps = fakeDeps()
    expect((await handleBillingNotice(request(), deps)).status).toBe(401)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it.each([
    ['outro app', { ...notice, app: 'ceramica' }],
    ['id inválido', { ...notice, user_id: 'x' }],
    ['versão inválida', { ...notice, version: 0 }],
    ['data inválida', { ...notice, entitlement: { access_until: 'amanhã' } }],
    ['sem access_until', { ...notice, entitlement: {} }],
  ])('formato inesperado: %s', async (_name, payload) => {
    const deps = fakeDeps()
    expect((await handleBillingNotice(signed(payload), deps)).status).toBe(400)
    expect(deps.apply).not.toHaveBeenCalled()
  })

  it('falha no banco: 500, para a Central tentar de novo', async () => {
    const deps = fakeDeps(
      vi.fn(async () => {
        throw new Error('banco fora')
      }),
    )
    expect((await handleBillingNotice(signed(), deps)).status).toBe(500)
  })

  it('só aceita POST', async () => {
    expect((await handleBillingNotice(new Request('https://app.test'), fakeDeps())).status).toBe(
      405,
    )
  })
})
