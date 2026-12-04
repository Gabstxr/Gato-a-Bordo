import { CreditCard, QrCode } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/use-auth'
import {
  billingErrorMessage,
  cancelSubscription,
  fetchBilling,
  formatLastDay,
  startCheckout,
  type AnnualPlan,
  type PaymentMethod,
  type Subscription,
} from '@/features/billing/billing-api'
import { billingUrl } from '@/features/billing/billing-url'
import { useAsyncResource } from '@/hooks/use-async-resource'
import { useConfirmAction } from '@/hooks/use-confirm-action'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { formatCents } from '@/lib/money'
import { reportError } from '@/lib/report-error'
import type { TripbookClient } from '@/lib/supabase'

/** De quanto em quanto tempo conferir o pagamento na volta do Asaas, e quantas vezes. */
const CONFIRM_INTERVAL_MS = 5000
const CONFIRM_ATTEMPTS = 24

/** Rota protegida que só existe com a cobrança ligada (ver `router.tsx`). */
export function PlansPage() {
  useDocumentTitle('Plano anual')
  const auth = useAuth()
  const baseUrl = billingUrl()

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader
        eyebrow="Plano"
        title="Plano anual"
        description="Para viagens com mais de 6 pessoas."
      />
      {auth.status === 'signed-in' && baseUrl !== null ? (
        <Plans client={auth.client} userId={auth.user.id} baseUrl={baseUrl} />
      ) : null}
    </PageContainer>
  )
}

type PlansProps = { client: TripbookClient; userId: string; baseUrl: string }

function Plans({ client, userId, baseUrl }: PlansProps) {
  const [params] = useSearchParams()
  const result = params.get('billing')
  const load = useCallback(() => fetchBilling(client, baseUrl), [client, baseUrl])
  // Voltar da página de pagamento não prova que pagou: confere na Central por até 2 minutos.
  const confirming = result === 'success'
  const subscribe = useCallback(
    (_refetch: () => void, refetchSilently: () => void) => {
      if (!confirming) return () => {}
      let left = CONFIRM_ATTEMPTS
      const timer = window.setInterval(() => {
        left -= 1
        refetchSilently()
        if (left === 0) window.clearInterval(timer)
      }, CONFIRM_INTERVAL_MS)
      return () => {
        window.clearInterval(timer)
      }
    },
    [confirming],
  )
  const billing = useAsyncResource(`billing:${userId}`, load, {
    errorContext: 'billing:overview',
    subscribe,
  })

  if (billing.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando seu plano…</span>
        <Skeleton className="h-56 w-full max-w-2xl" />
      </div>
    )
  }
  if (billing.status === 'error') {
    return <ErrorState title="Não conseguimos carregar seu plano" onRetry={billing.retry} />
  }

  const { plan, subscription } = billing.data
  return (
    <div className="max-w-2xl">
      <p role="status" className="mb-6 text-[0.9375rem] leading-relaxed empty:hidden">
        {result === 'success'
          ? subscription
            ? 'Pagamento confirmado. Boa viagem!'
            : 'Estamos confirmando seu pagamento. Isso costuma levar poucos minutos, e você não precisa pagar de novo.'
          : !subscription && (result === 'canceled' || result === 'expired')
            ? 'O pagamento não foi concluído. Nada foi cobrado.'
            : null}
      </p>
      {subscription ? (
        <CurrentSubscription
          subscription={subscription}
          onCancel={() => cancelSubscription(client, baseUrl)}
          onChanged={billing.retry}
        />
      ) : plan && !confirming ? (
        <Offer
          plan={plan}
          onCheckout={(method) => startCheckout(client, baseUrl, plan.code, method)}
        />
      ) : confirming ? (
        <Button type="button" variant="outline" onClick={billing.retry}>
          Conferir de novo
        </Button>
      ) : (
        <p>O plano anual não está à venda agora.</p>
      )}
    </div>
  )
}

function Offer({
  plan,
  onCheckout,
}: {
  plan: AnnualPlan
  onCheckout: (method: PaymentMethod) => Promise<string>
}) {
  const [pending, setPending] = useState<PaymentMethod | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  // Voltar do Asaas pode restaurar esta página da memória, com os botões ainda desligados.
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      inFlight.current = false
      setPending(null)
    }
    window.addEventListener('pageshow', reset)
    return () => {
      window.removeEventListener('pageshow', reset)
    }
  }, [])

  async function pay(method: PaymentMethod) {
    if (inFlight.current) return
    inFlight.current = true
    setPending(method)
    setError(null)
    try {
      // Com sucesso, os botões continuam desligados até a página de pagamento abrir.
      window.location.assign(await onCheckout(method))
    } catch (failure) {
      reportError(failure, 'billing:checkout')
      setError(billingErrorMessage(failure))
      setPending(null)
      inFlight.current = false
    }
  }

  return (
    <section
      aria-labelledby="plano-oferta"
      className="rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <h2 id="plano-oferta" className="text-3xl font-normal">
        {formatCents(plan.amountCents, 'BRL')} por ano
      </h2>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-[0.9375rem] leading-relaxed">
        <li>
          Até 30 pessoas em cada viagem de que você participa, mesmo que outra pessoa organize.
        </li>
        <li>
          Uma pessoa paga e vale para o grupo. Se alguém da viagem já assina, você não precisa.
        </li>
        <li>Quando o plano acabar, ninguém sai da viagem e nada é apagado.</li>
      </ul>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        No cartão, renova sozinho todo ano até você cancelar. No Pix, você paga cada ano se quiser.
        Viagens com até 6 pessoas continuam grátis.
      </p>
      {error ? <FormAlert className="mt-5">{error}</FormAlert> : null}
      <div className="mt-6 flex flex-wrap gap-3">
        <Button type="button" size="lg" disabled={pending !== null} onClick={() => void pay('PIX')}>
          <QrCode aria-hidden="true" />
          {pending === 'PIX' ? 'Abrindo…' : 'Pagar com Pix'}
        </Button>
        <Button
          type="button"
          size="lg"
          variant="outline"
          disabled={pending !== null}
          onClick={() => void pay('CREDIT_CARD')}
        >
          <CreditCard aria-hidden="true" />
          {pending === 'CREDIT_CARD' ? 'Abrindo…' : 'Assinar com cartão'}
        </Button>
      </div>
    </section>
  )
}

function subscriptionText({
  canceled,
  overdue,
  method,
  periodEnd,
  accessUntil,
}: Subscription): string {
  if (canceled) {
    return `A renovação está cancelada. O plano vale até ${formatLastDay(accessUntil)}.`
  }
  if (overdue) {
    return `A renovação está em aberto. O plano vale até ${formatLastDay(accessUntil)}.`
  }
  return method === 'CREDIT_CARD'
    ? `Renova sozinho no cartão em ${formatLastDay(periodEnd)}.`
    : `Pago até ${formatLastDay(periodEnd)}. O Pix da renovação aparece aqui 7 dias antes.`
}

function CurrentSubscription({
  subscription,
  onCancel,
  onChanged,
}: {
  subscription: Subscription
  onCancel: () => Promise<void>
  onChanged: () => void
}) {
  const cancel = useConfirmAction<true, { ok: false; error: unknown }>(
    async () => {
      try {
        await onCancel()
      } catch (error) {
        reportError(error, 'billing:cancel')
        return { ok: false, error }
      }
      onChanged()
      return { ok: true }
    },
    ({ error }) => billingErrorMessage(error),
  )
  const headingRef = useRef<HTMLHeadingElement>(null)

  return (
    <section
      aria-labelledby="plano-atual"
      className="rounded-xl border border-border bg-card p-5 sm:p-6"
    >
      <h2
        id="plano-atual"
        ref={headingRef}
        tabIndex={-1}
        className="text-3xl font-normal outline-none"
      >
        Você tem o plano anual
      </h2>
      <p className="mt-3 text-[0.9375rem] leading-relaxed">{subscriptionText(subscription)}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {subscription.paymentUrl ? (
          <Button asChild>
            <a href={subscription.paymentUrl}>Pagar a renovação</a>
          </Button>
        ) : null}
        {subscription.canceled ? null : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              cancel.open(true)
            }}
          >
            Cancelar renovação
          </Button>
        )}
      </div>
      {cancel.target ? (
        <ConfirmDialog
          title="Cancelar a renovação?"
          description={
            <p>
              Você não será mais cobrado.{' '}
              {subscription.overdue
                ? 'Como a renovação não foi paga, o plano termina agora.'
                : `O plano continua até ${formatLastDay(subscription.periodEnd)}.`}
            </p>
          }
          confirmLabel="Sim, cancelar"
          cancelLabel="Voltar"
          pending={cancel.pending}
          error={cancel.error}
          returnFocusTo={() => headingRef.current}
          onConfirm={() => void cancel.confirm()}
          onClose={cancel.close}
        />
      ) : null}
    </section>
  )
}
