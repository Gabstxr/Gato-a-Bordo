import { Receipt } from 'lucide-react'
import { Link } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { EXPENSE_CATEGORY_LABELS } from '@/features/finance/data/category-labels'
import type { ExpenseView, HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import { formatLongDay, parseDateOnly } from '@/lib/dates'
import { formatCents } from '@/lib/money'

import { memberName } from './people'

type ExpensesSectionProps = {
  expenses: readonly ExpenseView[]
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  meId: string
  currency: string
  canEdit: boolean
}

function dayLabel(spentOn: string): string {
  const date = parseDateOnly(spentOn)
  return date ? formatLongDay(date) : spentOn
}

function paidByLabel(
  expense: ExpenseView,
  members: readonly MemberView[],
  households: readonly HouseholdView[],
  meId: string,
): string {
  if (expense.paidByHouseholdId !== null) {
    const household = households.find((item) => item.id === expense.paidByHouseholdId)
    return `${household?.name ?? 'grupo'} (conta conjunta)`
  }
  return expense.paidBy === meId ? 'você' : memberName(members, expense.paidBy)
}

function groupByDay(expenses: readonly ExpenseView[]): { day: string; items: ExpenseView[] }[] {
  const groups: { day: string; items: ExpenseView[] }[] = []
  for (const expense of expenses) {
    const last = groups[groups.length - 1]
    if (last && last.day === expense.spentOn) last.items.push(expense)
    else groups.push({ day: expense.spentOn, items: [expense] })
  }
  return groups
}

/** Despesas da mais recente para a mais antiga, agrupadas por dia. */
export function ExpensesSection({
  expenses,
  members,
  households,
  meId,
  currency,
  canEdit,
}: ExpensesSectionProps) {
  if (expenses.length === 0) {
    return (
      <section aria-label="Despesas">
        <EmptyState
          icon={Receipt}
          illustration="gato-dormindo-mala"
          eyebrow="Despesas"
          headingLevel="h3"
          title="Nenhuma despesa ainda"
          description={
            canEdit ? (
              <p>Registre a primeira despesa para ver quem deve a quem.</p>
            ) : (
              <p>
                Quando o dono ou um editor registrar despesas, elas aparecem aqui. Seu papel é de
                leitor: você acompanha os valores, mas não registra despesas.
              </p>
            )
          }
          action={
            canEdit ? (
              <Button asChild>
                <Link to="nova">Registrar a primeira despesa</Link>
              </Button>
            ) : undefined
          }
        />
      </section>
    )
  }

  return (
    <section aria-labelledby="finance-expenses-title">
      <h3 id="finance-expenses-title" className="text-2xl leading-tight font-normal">
        Despesas
      </h3>
      <div className="mt-4 space-y-6">
        {groupByDay(expenses).map((group) => (
          <div key={group.day}>
            <h4 className="eyebrow">{dayLabel(group.day)}</h4>
            <ul className="mt-2 border-t border-foreground/15">
              {group.items.map((expense) => {
                const myShare = expense.shares.find((share) => share.userId === meId)
                const body = (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <div className="min-w-0">
                      <p className="font-serif text-lg leading-snug break-words">
                        {expense.description}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {EXPENSE_CATEGORY_LABELS[expense.category]} · pago por{' '}
                        {paidByLabel(expense, members, households, meId)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatCents(expense.amountCents, currency)}</p>
                      {myShare ? (
                        <p className="text-xs text-muted-foreground">
                          sua parte {formatCents(myShare.amountCents, currency)}
                        </p>
                      ) : null}
                    </div>
                  </div>
                )
                return (
                  <li key={expense.id} className="border-b border-border">
                    {canEdit ? (
                      <Link
                        to={`despesas/${expense.id}`}
                        className="-mx-2 block min-h-11 rounded-md px-2 py-3 transition-colors hover:bg-accent active:bg-accent/70"
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="py-3">{body}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}
