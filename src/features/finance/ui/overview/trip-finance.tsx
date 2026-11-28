import { Plus, Users } from 'lucide-react'
import { Link } from 'react-router'
import { useState } from 'react'

import { ErrorState } from '@/components/error-state'
import { NoticeBanner } from '@/components/notice-banner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { confirmedSettlements } from '@/features/finance'
import {
  confirmSettlement,
  createSettlements,
  deleteSettlement,
  type FinanceFailure,
} from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import { useTripFinance } from '@/features/finance/data/use-trip-finance'
import type { Trip } from '@/features/trips/types'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import { useTransientNotice } from '@/hooks/use-transient-notice'
import type { TripbookClient } from '@/lib/supabase'

import { BalancesSection, type BalanceView } from './balances-section'
import { ExpensesSection } from './expenses-section'
import { FinanceSummary } from './finance-summary'
import { SpendingChartsSection } from '@/features/finance/ui/charts/spending-charts-section'
import { SoloTripNotice } from '@/features/finance/ui/solo-trip-notice'
import { memberName } from './people'
import { PENDING_SECTION_ID, PendingSettlementsSection } from './pending-settlements-section'
import { SETTLEMENTS_SECTION_ID, SettlementsSection } from './settlements-section'
import type { SettlementFormValues } from './settlement-schema'
import { SuggestionsSection } from './suggestions-section'

type TripFinanceProps = {
  trip: Trip
}

/** Aba Financeiro de uma viagem real: resumo, saldos, acertos e despesas (núcleos ficam em Pessoas). */
export function TripFinance({ trip }: TripFinanceProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return <TripFinanceContent client={auth.client} userId={auth.user.id} trip={trip} />
}

type ContentProps = { client: TripbookClient; userId: string; trip: Trip }

function TripFinanceContent({ client, userId, trip }: ContentProps) {
  const finance = useTripFinance(client, userId, trip.id)
  const [view, setView] = useState<BalanceView>('person')
  const { notice, announce, clear: clearNotice } = useTransientNotice()

  // Confirmar ou apagar um pendente tira a linha (e o botão focado) da tela: o foco vai para a
  // lista que sobrou ou, se não sobrou pendente, para os pagamentos registrados.
  useFocusOnShrink(finance.derived?.pendingSettlements.length ?? 0, () =>
    document.getElementById(
      (finance.derived?.pendingSettlements.length ?? 0) > 0
        ? PENDING_SECTION_ID
        : SETTLEMENTS_SECTION_ID,
    ),
  )

  if (finance.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando o financeiro…</span>
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="mt-6 h-24 w-full" />
        <Skeleton className="mt-3 h-24 w-full" />
      </div>
    )
  }
  if (finance.status === 'error') {
    return (
      <ErrorState
        title="Não conseguimos carregar o financeiro"
        error={finance.error}
        onRetry={finance.retry}
      />
    )
  }
  if (finance.engineError !== null || finance.derived === null) {
    return (
      <ErrorState
        title="Não conseguimos calcular os saldos"
        description="Os dados mudaram enquanto eram carregados e ainda não fecham. Tente atualizar; se o problema continuar, recarregue a página em instantes."
        onRetry={finance.retry}
      />
    )
  }

  const { derived } = finance
  const { members, households, expenses, settlements } = finance.data
  const { currency } = trip
  const pending = derived.pendingSettlements
  const confirmed = confirmedSettlements(settlements)
  const canEdit = derived.canEditExpenses
  // Uma pessoa só: sem saldos, sugestões, pagamentos nem grupos; convida quem vai junto.
  const solo = members.length === 1

  async function register(values: SettlementFormValues): Promise<string | null> {
    clearNotice()
    const result = await createSettlements(client, trip.id, {
      fromUserId: values.fromUserId,
      toUserId: values.toUserId,
      amountCents: values.amount,
      paidAt: values.paidAt,
      note: values.note,
    })
    if (!result.ok) return financeErrorMessage(result.reason, result.code)
    // O banco só confirma sozinho quando quem registra é o próprio recebedor.
    announce(
      values.toUserId === userId
        ? 'Pagamento registrado. Os saldos foram atualizados.'
        : `Pagamento registrado. Fica pendente até ${memberName(members, values.toUserId)} confirmar.`,
    )
    finance.retry()
    return null
  }

  async function afterWrite<T extends { ok: true } | FinanceFailure>(
    promise: Promise<T>,
    message: string,
  ): Promise<T> {
    clearNotice()
    const result = await promise
    if (result.ok) {
      announce(message)
      finance.retry()
    }
    return result
  }

  return (
    <div className="space-y-6">
      <NoticeBanner notice={notice} />

      {canEdit ? (
        <div>
          <Button asChild size="lg">
            <Link to="nova">
              <Plus aria-hidden="true" />
              Registrar despesa
            </Link>
          </Button>
        </div>
      ) : null}

      {/* Seções planas, separadas por divisórias finas. */}
      <div className="divide-y divide-border *:py-8 *:first:pt-0 *:last:pb-0">
        <FinanceSummary
          totalSpentCents={derived.totalSpentCents}
          budgetCents={trip.budgetCents}
          currency={currency}
          myCostCents={derived.myCostCents}
        />

        <ExpensesSection
          expenses={expenses}
          members={members}
          households={households}
          meId={userId}
          currency={currency}
          canEdit={canEdit}
        />

        <SpendingChartsSection
          expenses={expenses}
          derived={derived}
          members={members}
          meId={userId}
          currency={currency}
        />

        {solo ? <SoloTripNotice tripId={trip.id} /> : null}

        {solo ? null : (
          <BalancesSection
            derived={derived}
            members={members}
            households={households}
            meId={userId}
            currency={currency}
            view={view}
            onViewChange={setView}
          />
        )}

        {solo ? null : (
          <SuggestionsSection
            derived={derived}
            members={members}
            households={households}
            meId={userId}
            currency={currency}
            view={view}
            tripStartDate={trip.startDate}
            tripEndDate={trip.endDate}
            onRegister={register}
          />
        )}

        {solo || pending.length === 0 ? null : (
          <PendingSettlementsSection
            pending={pending}
            members={members}
            meId={userId}
            currency={currency}
            isOwner={derived.myRole === 'owner'}
            canEdit={canEdit}
            onConfirm={(id) =>
              afterWrite(
                confirmSettlement(client, id),
                'Recebimento confirmado. Os saldos foram atualizados.',
              )
            }
            onDelete={(id) =>
              afterWrite(deleteSettlement(client, trip.id, id), 'Registro do pagamento apagado.')
            }
          />
        )}

        {solo ? null : (
          <SettlementsSection
            settlements={confirmed}
            members={members}
            meId={userId}
            currency={currency}
            canEdit={canEdit}
            onDelete={(id) =>
              afterWrite(deleteSettlement(client, trip.id, id), 'Pagamento apagado.')
            }
          />
        )}

        {solo ? null : (
          <p>
            <Link
              to={`/viagens/${trip.id}/pessoas`}
              className="inline-flex min-h-11 items-center gap-2 font-medium text-primary-ink underline underline-offset-4"
            >
              <Users aria-hidden="true" className="size-4" />
              {canEdit ? 'Gerenciar' : 'Ver'} casais e famílias em Pessoas
            </Link>
          </p>
        )}
      </div>
    </div>
  )
}
