import { ArrowRight, Receipt } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { EXPENSE_CATEGORY_LABELS } from '@/features/finance/data/category-labels'
import type { ExpenseView, HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import { CategoryIcon } from '@/features/finance/ui/category-icon'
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

/** Quantas despesas aparecem antes de "Ver todas". */
const PREVIEW_COUNT = 6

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
    return `${household?.name ?? 'casal/família'} (conta conjunta)`
  }
  return expense.paidBy === meId ? 'você' : memberName(members, expense.paidBy)
}

/** Complemento da linha de detalhe: pessoas fora do app na divisão (vazio sem elas). */
function outsideLabel(extraPeople: number): string {
  if (extraPeople === 0) return ''
  return ` · +${String(extraPeople)} fora do app`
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
  const [showAll, setShowAll] = useState(false)
  if (expenses.length === 0) {
    return (
      <section aria-label="Despesas">
        <EmptyState
          icon={Receipt}
          eyebrow="Despesas"
          headingLevel="h3"
          title="Nenhuma despesa ainda"
          description={
            canEdit ? (
              <p>Registre a primeira despesa para ver quem deve a quem.</p>
            ) : (
              <p>As despesas aparecem aqui quando o dono ou um editor registrar.</p>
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

  const hidden = expenses.length - PREVIEW_COUNT
  const visible = showAll || hidden <= 0 ? expenses : expenses.slice(0, PREVIEW_COUNT)

  return (
    <section aria-labelledby="finance-expenses-title">
      <h3 id="finance-expenses-title" className="text-2xl leading-tight font-normal">
        Despesas
      </h3>
      <div id="finance-expenses-list" className="mt-3 space-y-4">
        {groupByDay(visible).map((group) => (
          <div key={group.day}>
            <h4 className="eyebrow">{dayLabel(group.day)}</h4>
            <ul className="mt-1">
              {group.items.map((expense) => {
                const myShare = expense.shares.find((share) => share.userId === meId)
                // Linha 1: nome e valor. Linha 2: categoria, quem pagou e sua parte.
                const body = (
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3">
                    <CategoryIcon category={expense.category} className="row-span-2" />
                    <p className="truncate text-[0.9375rem] font-medium">{expense.description}</p>
                    <p className="font-mono text-sm font-medium tabular-nums">
                      {formatCents(expense.amountCents, currency)}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {EXPENSE_CATEGORY_LABELS[expense.category]}
                      {outsideLabel(expense.extraPeople ?? 0)} · pago por{' '}
                      {paidByLabel(expense, members, households, meId)}
                    </p>
                    {myShare ? (
                      <p className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                        sua parte {formatCents(myShare.amountCents, currency)}
                      </p>
                    ) : (
                      <span />
                    )}
                  </div>
                )
                return (
                  <li key={expense.id} className="border-b border-border/60 last:border-b-0">
                    {canEdit ? (
                      <Link
                        to={`despesas/${expense.id}`}
                        className="-mx-2 block min-h-11 rounded-md px-2 py-2 transition-colors hover:bg-accent active:bg-accent/70"
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="py-2">{body}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      {hidden > 0 ? (
        <Button
          type="button"
          variant="ghost"
          aria-expanded={showAll}
          aria-controls="finance-expenses-list"
          className="mt-2 -ml-2 text-primary-ink"
          onClick={() => {
            setShowAll((current) => !current)
          }}
        >
          {showAll ? 'Mostrar menos' : `Ver todas as despesas (${String(expenses.length)})`}
          {showAll ? null : <ArrowRight aria-hidden="true" />}
        </Button>
      ) : null}
    </section>
  )
}
