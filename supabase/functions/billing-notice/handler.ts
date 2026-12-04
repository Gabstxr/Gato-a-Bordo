/**
 * Edge Function billing-notice: a Central de cobrança avisa até quando a pessoa tem o plano pago.
 *
 * Quem chama não tem login: a prova é a assinatura HMAC do corpo, com um segredo que só este app
 * e a Central conhecem. Contrato em `docs/integrar-app.md` da Central. Este arquivo não depende
 * do Deno (os testes do Vitest o importam).
 *
 * Respostas: 200 { applied } | 400 invalid_request | 401 invalid_signature
 *   | 405 method_not_allowed | 413 too_large | 500 server_error. Fora 200, a Central tenta de novo.
 */

export interface BillingNotice {
  userId: string
  version: number
  /** Nulo: sem acesso. */
  accessUntil: string | null
}

export interface BillingNoticeDeps {
  secret: string
  now: () => Date
  /** Falso quando nada mudou (aviso velho ou pessoa que não existe mais). */
  apply: (notice: BillingNotice) => Promise<boolean>
  /** Registra só o contexto e a mensagem (nunca segredo ou dado da pessoa). */
  logError: (context: string, error: unknown) => void
}

/** Id deste app na Central. */
export const BILLING_APP_ID = 'gato-a-bordo'

const MAX_AGE_SECONDS = 5 * 60
const MAX_BODY_LENGTH = 10_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SIGNATURE = /^[0-9a-f]{64}$/

const json = (status: number, body: Record<string, unknown>) => Response.json(body, { status })

/** `crypto.subtle.verify` compara sem revelar, pelo tempo, quantos caracteres bateram. */
async function isSigned(secret: string, message: string, signature: string): Promise<boolean> {
  if (!SIGNATURE.test(signature)) return false
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const bytes = Uint8Array.from(signature.match(/../g) ?? [], (pair) => parseInt(pair, 16))
  return crypto.subtle.verify('HMAC', key, bytes, encoder.encode(message))
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseNotice(body: string): BillingNotice | null {
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return null
  }
  if (!isObject(data) || data.app !== BILLING_APP_ID || !isObject(data.entitlement)) return null
  const { user_id: userId, version } = data
  const { access_until: accessUntil } = data.entitlement
  if (typeof userId !== 'string' || !UUID.test(userId)) return null
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) return null
  if (accessUntil === null) return { userId, version, accessUntil }
  if (typeof accessUntil !== 'string' || Number.isNaN(Date.parse(accessUntil))) return null
  return { userId, version, accessUntil }
}

export async function handleBillingNotice(
  request: Request,
  deps: BillingNoticeDeps,
): Promise<Response> {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const timestamp = request.headers.get('X-Billing-Timestamp') ?? ''
  const age = Math.abs(deps.now().getTime() / 1000 - Number(timestamp))
  if (!/^\d{1,12}$/.test(timestamp) || age > MAX_AGE_SECONDS) {
    return json(401, { error: 'invalid_signature' })
  }
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_LENGTH) {
    return json(413, { error: 'too_large' })
  }

  try {
    const body = await request.text()
    const signature = request.headers.get('X-Billing-Signature') ?? ''
    if (!(await isSigned(deps.secret, `${timestamp}.${body}`, signature))) {
      return json(401, { error: 'invalid_signature' })
    }
    const notice = parseNotice(body)
    if (notice === null) {
      deps.logError('parse', new Error('aviso assinado com formato inesperado'))
      return json(400, { error: 'invalid_request' })
    }
    return json(200, { applied: await deps.apply(notice) })
  } catch (error) {
    deps.logError('apply', error)
    return json(500, { error: 'server_error' })
  }
}
