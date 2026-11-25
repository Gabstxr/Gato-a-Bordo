import {
  checkNonNegativeCents,
  checkPositiveCents,
  compareIds,
  isSafeBigInt,
  MAX_SPLITS,
} from './cents'
import { err, must, ok, type Result } from './result'
import type {
  FinanceError,
  PersonBalance,
  Settlement,
  SplitError,
  StoredExpense,
  UserId,
} from './types'

export interface StoredBalanceInput {
  readonly expenses: readonly StoredExpense[]
  readonly settlements: readonly Settlement[]
  readonly members: readonly UserId[]
}

interface Totals {
  paid: bigint
  owed: bigint
  received: bigint
  sent: bigint
}

/** Valida uma despesa gravada só com as regras do servidor (o modo de divisão não é conhecido). */
function validateStoredExpense(
  expense: StoredExpense,
  members: ReadonlySet<UserId>,
): SplitError | null {
  const expenseId = expense.id
  const total = checkPositiveCents(expense.amountCents)
  if (total === 'overflow') return { type: 'overflow', expenseId }
  if (total === 'invalid') {
    return { type: 'invalid_amount', expenseId, userId: null, value: expense.amountCents }
  }
  if (!members.has(expense.paidBy)) {
    return { type: 'payer_not_member', expenseId, userId: expense.paidBy }
  }
  if (expense.shares.length === 0) return { type: 'empty_participants', expenseId }
  if (expense.shares.length > MAX_SPLITS) {
    return {
      type: 'too_many_participants',
      expenseId,
      count: expense.shares.length,
      max: MAX_SPLITS,
    }
  }
  const seen = new Set<UserId>()
  let sum = 0n
  for (const share of expense.shares) {
    if (!members.has(share.userId)) return { type: 'not_member', expenseId, userId: share.userId }
    if (seen.has(share.userId)) {
      return { type: 'duplicate_participant', expenseId, userId: share.userId }
    }
    seen.add(share.userId)
    const check = checkNonNegativeCents(share.amountCents)
    if (check === 'overflow') return { type: 'overflow', expenseId }
    if (check === 'invalid') {
      return { type: 'invalid_amount', expenseId, userId: share.userId, value: share.amountCents }
    }
    sum += BigInt(share.amountCents)
  }
  if (sum !== BigInt(expense.amountCents)) {
    // No máximo 100 partes de 10^12: a soma cabe em Number.
    return {
      type: 'amount_mismatch',
      expenseId,
      expectedCents: expense.amountCents,
      actualCents: Number(sum),
    }
  }
  return null
}

/**
 * Saldo por pessoa a partir das partes GRAVADAS (fonte de verdade); nunca redivide.
 * Partes válidas fora do padrão (ex.: `equal` gravado como [0, 1, 1]) são respeitadas.
 * Valida só as regras do servidor: total e acertos em 1..10^12, partes em 0..10^12, até 100
 * partes, soma das partes = total, participantes e pagador membros, sem duplicados.
 *
 * Saldo = pago − devido + acertos pagos − acertos recebidos (positivo = a receber).
 * Quem RECEBE um acerto já foi reembolsado (a receber diminui); quem PAGA reduz a dívida.
 * Soma de todos os saldos = 0. Resultado ordenado por id. Falha no primeiro erro de domínio.
 * Ids repetidos de despesa ou de acerto falham com `duplicate_id`.
 *
 * Consistência de leitura: despesas e partes devem vir de uma leitura consistente (um único
 * SELECT com embed, `expenses?select=*,expense_splits(*)`, ou uma RPC/view). Com leituras
 * separadas, um update concorrente da despesa entre elas gera `amount_mismatch` e derruba o
 * saldo da viagem inteira.
 */
export function computeBalancesFromStored(
  input: StoredBalanceInput,
): Result<PersonBalance[], FinanceError> {
  const memberIds = [...new Set(input.members)].sort(compareIds)
  const memberSet = new Set(memberIds)
  const totals = new Map<UserId, Totals>(
    memberIds.map((id) => [id, { paid: 0n, owed: 0n, received: 0n, sent: 0n }]),
  )

  const expenseIds = new Set<string>()
  for (const expense of input.expenses) {
    if (expenseIds.has(expense.id)) return err({ type: 'duplicate_id', id: expense.id })
    expenseIds.add(expense.id)
    const invalid = validateStoredExpense(expense, memberSet)
    if (invalid) return err(invalid)
    must(totals.get(expense.paidBy), 'pagador validado sem totais').paid += BigInt(
      expense.amountCents,
    )
    for (const share of expense.shares) {
      must(totals.get(share.userId), 'participante validado sem totais').owed += BigInt(
        share.amountCents,
      )
    }
  }

  const settlementIds = new Set<string>()
  for (const [index, s] of input.settlements.entries()) {
    if (settlementIds.has(s.id)) return err({ type: 'duplicate_id', id: s.id })
    settlementIds.add(s.id)
    const check = checkPositiveCents(s.amountCents)
    if (check === 'overflow') return err({ type: 'settlement_overflow', index })
    if (check === 'invalid') {
      return err({ type: 'settlement_invalid_amount', index, value: s.amountCents })
    }
    if (s.fromUserId === s.toUserId) {
      return err({ type: 'settlement_self', index, userId: s.fromUserId })
    }
    const from = totals.get(s.fromUserId)
    const to = totals.get(s.toUserId)
    if (!from) return err({ type: 'settlement_not_member', index, userId: s.fromUserId })
    if (!to) return err({ type: 'settlement_not_member', index, userId: s.toUserId })
    from.sent += BigInt(s.amountCents)
    to.received += BigInt(s.amountCents)
  }

  const balances: PersonBalance[] = []
  for (const userId of memberIds) {
    const t = must(totals.get(userId), 'membro sem totais')
    const balance = t.paid - t.owed - t.received + t.sent
    if (![t.paid, t.owed, t.received, t.sent, balance].every(isSafeBigInt)) {
      return err({ type: 'balance_overflow', userId })
    }
    balances.push({
      userId,
      paidCents: Number(t.paid),
      owedCents: Number(t.owed),
      settlementsReceivedCents: Number(t.received),
      settlementsPaidCents: Number(t.sent),
      balanceCents: Number(balance),
    })
  }
  return ok(balances)
}
