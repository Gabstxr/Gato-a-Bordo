import { Receipt } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import {
  createExpense,
  updateExpense,
  type ExpenseInput,
} from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import { useTripFinance } from '@/features/finance/data/use-trip-finance'
import type { TripbookClient } from '@/lib/supabase'

import { DeleteExpenseSection } from './delete-expense-section'
import { ExpenseChangedNotice } from './expense-changed-notice'
import { ExpenseForm, type ExpenseSubmitResult } from './expense-form'
import type { ExpenseFormValues } from './expense-form-schema'
import { defaultExpenseValues, valuesFromExpense } from './expense-form-values'

type TripInfo = { id: string; currency: string; startDate: string; endDate: string }

type ExpenseScreenProps = {
  trip: TripInfo
  isExample: boolean
  /** Sem `expenseId`, cria; com ele, edita. */
  expenseId?: string | undefined
}

function toInput(values: ExpenseFormValues): ExpenseInput {
  return {
    paidBy: values.paidBy,
    paidByHouseholdId: values.paidByHouseholdId,
    amountCents: values.amountCents,
    description: values.description,
    category: values.category,
    spentOn: values.spentOn,
    splitMode: values.splitMode,
    splits: values.splits,
  }
}

/** Estados de página (exemplo, sem backend, carregando, erro, permissão) e o formulário. */
export function ExpenseScreen({ trip, isExample, expenseId }: ExpenseScreenProps) {
  const auth = useAuth()

  if (isExample) {
    return (
      <EmptyState
        icon={Receipt}
        headingLevel="h3"
        title="Aqui você registra as despesas"
        description={
          <p>
            Numa viagem sua, este formulário registra quanto foi gasto, quem pagou e como o valor é
            dividido entre as pessoas. A pré-visualização não grava nada.
          </p>
        }
      />
    )
  }
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <ExpenseScreenContent
      client={auth.client}
      userId={auth.user.id}
      trip={trip}
      expenseId={expenseId}
    />
  )
}

type ContentProps = {
  client: TripbookClient
  userId: string
  trip: TripInfo
  expenseId: string | undefined
}

function ExpenseScreenContent({ client, userId, trip, expenseId }: ContentProps) {
  const finance = useTripFinance(client, userId, trip.id)
  const navigate = useNavigate()
  // Fixa "hoje" no primeiro render: o padrão da data não muda se a tela re-renderizar.
  const [today] = useState(() => new Date())
  // Id da despesa nova, gerado uma vez por formulário e reenviado em toda tentativa: um
  // reenvio depois de timeout não duplica a despesa (create_expense com p_expense_id).
  const [newExpenseId] = useState(() => crypto.randomUUID())
  const backTo = `/viagens/${trip.id}/financeiro`

  if (finance.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-4 h-12 w-full" />
        <Skeleton className="mt-4 h-40 w-full" />
      </div>
    )
  }
  if (finance.status === 'error') {
    return (
      <ErrorState
        title="Não foi possível carregar a viagem"
        error={finance.error}
        onRetry={finance.retry}
      />
    )
  }
  if (finance.engineError || !finance.derived) {
    return (
      <ErrorState
        title="Não foi possível calcular os dados financeiros"
        description="Os dados desta viagem estão inconsistentes. Tente atualizar; se continuar, avise o dono da viagem."
        onRetry={finance.retry}
      />
    )
  }

  const { derived } = finance
  const { members, households, expenses } = finance.data

  if (!derived.canEditExpenses) {
    return (
      <EmptyState
        icon={Receipt}
        headingLevel="h3"
        title="Só dono e editores registram despesas"
        description={
          <p>
            Seu papel nesta viagem é de leitor. Você pode acompanhar as despesas e os saldos, mas
            quem cria ou altera lançamentos é o dono ou um editor.
          </p>
        }
        action={<BackLink to={backTo} label="Voltar ao financeiro" />}
      />
    )
  }

  const expense = expenseId === undefined ? undefined : expenses.find((e) => e.id === expenseId)
  if (expenseId !== undefined && !expense) {
    return (
      <EmptyState
        icon={Receipt}
        headingLevel="h3"
        title="Despesa não encontrada"
        description={<p>Esta despesa não existe mais ou foi apagada por outra pessoa.</p>}
        action={<BackLink to={backTo} label="Voltar ao financeiro" />}
      />
    )
  }

  async function save(values: ExpenseFormValues): Promise<ExpenseSubmitResult> {
    const input = toInput(values)
    const result = expense
      ? await updateExpense(client, expense.id, input)
      : await createExpense(client, trip.id, newExpenseId, input)
    if (!result.ok) return { ok: false, message: financeErrorMessage(result.reason, result.code) }
    void navigate(backTo, { replace: true })
    return { ok: true }
  }

  return (
    <>
      {expense ? <ExpenseChangedNotice updatedAt={expense.updatedAt} /> : null}
      <ExpenseForm
        trip={trip}
        members={members}
        households={households}
        householdMap={derived.householdMap}
        currentUserId={userId}
        initialValues={
          expense
            ? valuesFromExpense(expense, members)
            : defaultExpenseValues({
                members,
                currentUserId: userId,
                today,
                tripStart: trip.startDate,
                tripEnd: trip.endDate,
              })
        }
        {...(expense ? { expenseId: expense.id } : {})}
        submitLabel={expense ? 'Salvar alterações' : 'Registrar despesa'}
        submittingLabel={expense ? 'Salvando…' : 'Registrando…'}
        cancelTo={backTo}
        onSubmit={save}
      />
      {expense ? (
        <DeleteExpenseSection
          client={client}
          tripId={trip.id}
          expenseId={expense.id}
          description={expense.description}
          onDeleted={() => void navigate(backTo, { replace: true })}
        />
      ) : null}
    </>
  )
}
