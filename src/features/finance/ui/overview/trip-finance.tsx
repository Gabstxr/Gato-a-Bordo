import { Link } from 'react-router'
import { useEffect, useState } from 'react'

import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { confirmedSettlements } from '@/features/finance'
import {
  confirmSettlement,
  createHousehold,
  createSettlements,
  deleteHousehold,
  deleteSettlement,
  renameHousehold,
  setMemberHousehold,
  type FinanceFailure,
} from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import { useTripFinance } from '@/features/finance/data/use-trip-finance'
import type { Trip } from '@/features/trips/types'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import type { TripbookClient } from '@/lib/supabase'

import { BalancesSection, type BalanceView } from './balances-section'
import { ExpensesSection } from './expenses-section'
import { FinanceSummary } from './finance-summary'
import { HouseholdsSection } from './households-section'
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

/** Aba Financeiro de uma viagem real: resumo, saldos, acertos, despesas e núcleos. */
export function TripFinance({ trip }: TripFinanceProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return <TripFinanceContent client={auth.client} userId={auth.user.id} trip={trip} />
}

/** Quanto tempo o aviso de sucesso fica na tela. */
export const NOTICE_DURATION_MS = 6000

type ContentProps = { client: TripbookClient; userId: string; trip: Trip }

function TripFinanceContent({ client, userId, trip }: ContentProps) {
  const finance = useTripFinance(client, userId, trip.id)
  const [view, setView] = useState<BalanceView>('person')
  // `id` muda a cada ação: o texto é remontado e o leitor de tela anuncia de novo, mesmo repetido.
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null)

  useEffect(() => {
    if (notice === null) return
    const timer = setTimeout(() => {
      setNotice(null)
    }, NOTICE_DURATION_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [notice])

  function announce(text: string) {
    setNotice((current) => ({ id: (current?.id ?? 0) + 1, text }))
  }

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
        title="Não foi possível carregar o financeiro"
        error={finance.error}
        onRetry={finance.retry}
      />
    )
  }
  if (finance.engineError !== null || finance.derived === null) {
    return (
      <ErrorState
        title="Não foi possível calcular os saldos"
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
    setNotice(null)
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
    setNotice(null)
    const result = await promise
    if (result.ok) {
      announce(message)
      finance.retry()
    }
    return result
  }

  return (
    <div className="space-y-12">
      <p role="status" className="sr-only">
        {notice ? <span key={notice.id}>{notice.text}</span> : null}
      </p>
      {notice ? (
        <p
          aria-hidden="true"
          className="rounded-md bg-primary-soft px-4 py-3 text-sm text-primary-ink"
        >
          {notice.text}
        </p>
      ) : null}

      {canEdit ? (
        <div>
          <Button asChild size="lg">
            <Link to="nova">Registrar despesa</Link>
          </Button>
        </div>
      ) : null}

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

      {solo ? null : (
        <SettlementsSection
          settlements={confirmed}
          members={members}
          meId={userId}
          currency={currency}
          canEdit={canEdit}
          onDelete={(id) => afterWrite(deleteSettlement(client, trip.id, id), 'Pagamento apagado.')}
        />
      )}

      {solo ? null : (
        <HouseholdsSection
          households={households}
          members={members}
          canEdit={canEdit}
          onCreate={(input) => afterWrite(createHousehold(client, trip.id, input), 'Grupo criado.')}
          onRename={(id, name) =>
            afterWrite(renameHousehold(client, trip.id, id, name), 'Nome atualizado.')
          }
          onDelete={(id) => afterWrite(deleteHousehold(client, trip.id, id), 'Grupo apagado.')}
          onAssign={(memberId, householdId) =>
            afterWrite(
              setMemberHousehold(client, trip.id, memberId, householdId),
              'Grupo da pessoa atualizado.',
            )
          }
        />
      )}
    </div>
  )
}
