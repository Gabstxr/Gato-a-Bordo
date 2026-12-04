import { z } from 'zod'

import type { TripbookClient } from '@/lib/supabase'

/**
 * Chamadas à Central de cobrança, com o login da própria pessoa. O navegador manda só o código do
 * plano: o preço e o endereço de volta vêm do banco da Central.
 */
export type PaymentMethod = 'PIX' | 'CREDIT_CARD'

const planSchema = z.object({
  code: z.string(),
  name: z.string(),
  cycle: z.enum(['MONTHLY', 'YEARLY']),
  amount_cents: z.number().int().positive(),
})

const statusSchema = z.object({
  entitlement: z
    .object({
      plan: z.string().nullable(),
      method: z.enum(['PIX', 'CREDIT_CARD']).nullable(),
      current_period_end: z.string().nullable(),
      access_until: z.string().nullable(),
      cancel_at_period_end: z.boolean(),
    })
    .nullable(),
  payment_url: z.url({ protocol: /^https$/ }).nullable(),
})

const checkoutSchema = z.object({ url: z.url({ protocol: /^https$/ }) })
const errorSchema = z.object({ error: z.string() })

export type AnnualPlan = { code: string; amountCents: number }

export type Subscription = {
  method: PaymentMethod | null
  /** Vencimento: até quando está pago, sem a tolerância. */
  periodEnd: string
  /** Até quando o acesso vale. */
  accessUntil: string
  canceled: boolean
  /** Passou do vencimento sem pagar: vale só a tolerância. */
  overdue: boolean
  /** Cobrança da renovação em aberto no Asaas. */
  paymentUrl: string | null
}

export type BillingOverview = { plan: AnnualPlan | null; subscription: Subscription | null }

export class BillingError extends Error {
  /** Status HTTP, ou 0 sem resposta. */
  readonly status: number
  readonly code: string

  constructor(status: number, code: string) {
    super(`Central de cobrança: ${String(status)} ${code}`)
    this.status = status
    this.code = code
  }
}

const MESSAGES: Record<string, string> = {
  already_subscribed: 'Você já tem o plano anual. Atualize a página para ver sua assinatura.',
  checkout_in_progress:
    'Seu último pagamento ainda está sendo conferido. Espere alguns minutos antes de tentar de novo.',
  too_many_attempts: 'Muitas tentativas. Espere uma hora e tente de novo.',
  payment_unavailable: 'O pagamento está fora do ar agora. Tente de novo em alguns minutos.',
  not_authenticated: 'Sua sessão expirou. Entre de novo e tente outra vez.',
  network: 'Sem conexão. Confira sua internet e tente de novo.',
}

export function billingErrorMessage(error: unknown): string {
  const known = error instanceof BillingError ? MESSAGES[error.code] : undefined
  return known ?? 'Não deu certo agora. Tente de novo em alguns minutos.'
}

async function call<T>(
  client: TripbookClient,
  baseUrl: string,
  path: string,
  schema: z.ZodType<T>,
  body?: Record<string, string>,
): Promise<T> {
  // getSession renova o token vencido antes de devolver.
  const { data } = await client.auth.getSession()
  if (!data.session) throw new BillingError(401, 'not_authenticated')
  let response: Response
  try {
    response = await fetch(`${baseUrl}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new BillingError(0, 'network')
  }
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const parsed = errorSchema.safeParse(payload)
    throw new BillingError(response.status, parsed.success ? parsed.data.error : 'unknown')
  }
  const parsed = schema.safeParse(payload)
  if (!parsed.success) throw new BillingError(response.status, 'invalid_response')
  return parsed.data
}

function toSubscription(
  { entitlement, payment_url: paymentUrl }: z.infer<typeof statusSchema>,
  now: Date,
): Subscription | null {
  if (!entitlement?.access_until || !entitlement.current_period_end) return null
  if (new Date(entitlement.access_until) <= now) return null
  return {
    method: entitlement.method,
    periodEnd: entitlement.current_period_end,
    accessUntil: entitlement.access_until,
    canceled: entitlement.cancel_at_period_end,
    overdue: new Date(entitlement.current_period_end) <= now,
    paymentUrl,
  }
}

export async function fetchBilling(
  client: TripbookClient,
  baseUrl: string,
): Promise<BillingOverview> {
  const [{ plans }, status] = await Promise.all([
    call(client, baseUrl, 'plans', z.object({ plans: z.array(planSchema) })),
    call(client, baseUrl, 'status', statusSchema),
  ])
  const annual = plans.find((plan) => plan.cycle === 'YEARLY')
  return {
    plan: annual ? { code: annual.code, amountCents: annual.amount_cents } : null,
    subscription: toSubscription(status, new Date()),
  }
}

/** Abre a compra e devolve a página de pagamento do Asaas. */
export async function startCheckout(
  client: TripbookClient,
  baseUrl: string,
  plan: string,
  method: PaymentMethod,
): Promise<string> {
  const { url } = await call(client, baseUrl, 'checkout', checkoutSchema, {
    plan,
    cycle: 'YEARLY',
    method,
  })
  return url
}

export async function cancelSubscription(client: TripbookClient, baseUrl: string): Promise<void> {
  await call(client, baseUrl, 'cancel', statusSchema, {})
}

const dayFormat = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'America/Sao_Paulo',
})

/** Último dia inteiro antes do instante, no fuso da cobrança: "3 de janeiro de 2028". */
export function formatLastDay(until: string): string {
  return dayFormat.format(new Date(new Date(until).getTime() - 1))
}
