import type { ExpenseView, MemberView } from '@/features/finance/data/finance-api'

import { centsToInput } from '@/lib/money'

import {
  defaultSpentOn,
  emptyParticipants,
  type ExpenseFormRaw,
  type ParticipantRaw,
} from './expense-form-model'

/** Valores de uma despesa nova: todos participam, paga quem está logado, data de hoje. */
export function defaultExpenseValues(options: {
  members: readonly MemberView[]
  currentUserId: string
  today: Date
  tripStart: string
  tripEnd: string
}): ExpenseFormRaw {
  const ids = options.members.map((member) => member.userId)
  const paidBy = ids.includes(options.currentUserId) ? options.currentUserId : (ids[0] ?? '')
  return {
    description: '',
    amount: '',
    category: 'outros',
    spentOn: defaultSpentOn(options.today, options.tripStart, options.tripEnd),
    paidBy,
    paidByHouseholdId: '',
    splitMode: 'equal',
    participants: emptyParticipants(ids, true),
    extraPeople: '0',
  }
}

/** Valores como o `useWatch` os devolve: qualquer campo pode faltar. */
export interface PartialExpenseFormRaw {
  description?: string | undefined
  amount?: string | undefined
  category?: string | undefined
  spentOn?: string | undefined
  paidBy?: string | undefined
  paidByHouseholdId?: string | undefined
  splitMode?: ExpenseFormRaw['splitMode'] | undefined
  participants?: Record<string, Partial<ParticipantRaw> | undefined> | undefined
  extraPeople?: string | undefined
}

/** Completa os valores parciais do `useWatch` com os iniciais (puro, sem mutar nada). */
export function normalizeExpenseRaw(
  partial: PartialExpenseFormRaw,
  initial: ExpenseFormRaw,
): ExpenseFormRaw {
  const participants: Record<string, ParticipantRaw> = {}
  for (const [id, base] of Object.entries(initial.participants)) {
    const current = partial.participants?.[id]
    participants[id] = {
      included: current?.included ?? base.included,
      amount: current?.amount ?? base.amount,
      shares: current?.shares ?? base.shares,
    }
  }
  return {
    description: partial.description ?? initial.description,
    amount: partial.amount ?? initial.amount,
    category: partial.category ?? initial.category,
    spentOn: partial.spentOn ?? initial.spentOn,
    paidBy: partial.paidBy ?? initial.paidBy,
    paidByHouseholdId: partial.paidByHouseholdId ?? initial.paidByHouseholdId,
    splitMode: partial.splitMode ?? initial.splitMode,
    participants,
    extraPeople: partial.extraPeople ?? initial.extraPeople,
  }
}

/** Preenche o formulário a partir da despesa gravada (partes são a fonte de verdade). */
export function valuesFromExpense(
  expense: ExpenseView,
  members: readonly MemberView[],
): ExpenseFormRaw {
  const byUser = new Map(expense.shares.map((share) => [share.userId, share.amountCents]))
  const participants: Record<string, ParticipantRaw> = {}
  for (const member of members) {
    const cents = byUser.get(member.userId)
    participants[member.userId] = {
      included: cents !== undefined,
      amount: expense.splitMode === 'by_amount' && cents !== undefined ? centsToInput(cents) : '',
      shares: String(expense.sharesPerUser?.[member.userId] ?? 1),
    }
  }
  return {
    description: expense.description,
    amount: centsToInput(expense.amountCents),
    category: expense.category,
    spentOn: expense.spentOn,
    paidBy: expense.paidBy,
    paidByHouseholdId: expense.paidByHouseholdId ?? '',
    splitMode: expense.splitMode,
    participants,
    extraPeople: String(expense.extraPeople ?? 0),
  }
}

/**
 * Viagem de uma pessoa só: a despesa é toda dela (paga por ela, divisão igual só com ela).
 * Ignora conta conjunta, modo e participantes vindos de uma despesa antiga.
 */
export function soloExpenseValues(raw: ExpenseFormRaw, memberId: string): ExpenseFormRaw {
  return {
    ...raw,
    paidBy: memberId,
    paidByHouseholdId: '',
    splitMode: 'equal',
    participants: { [memberId]: { included: true, amount: '', shares: '1' } },
  }
}
