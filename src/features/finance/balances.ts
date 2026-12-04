import {
  checkNonNegativeCents,
  checkPositiveCents,
  compareIds,
  isSafeBigInt,
  MAX_SPLITS,
} from './cents'
import { membersOfHousehold } from './households'
import { err, must, ok, type Result } from './result'
import { validExtraPeople } from './split'
import type {
  FinanceError,
  HouseholdId,
  HouseholdMap,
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
  /**
   * Pessoa -> núcleo (só de quem tem núcleo). Usado para distribuir o valor pago das despesas
   * em conta conjunta entre os membros do núcleo.
   */
  readonly households: HouseholdMap
  /**
   * Ids de núcleos que existem na viagem. Opcional: se informado, uma despesa conjunta de um
   * núcleo fora dele falha com `unknown_household`.
   */
  readonly knownHouseholdIds?: ReadonlySet<HouseholdId>
}

interface Totals {
  paid: bigint
  owed: bigint
  outside: bigint
  received: bigint
  sent: bigint
}

/** Valida uma despesa gravada só com as regras do servidor (o modo de divisão não é conhecido). */
function validateStoredExpense(
  expense: StoredExpense,
  members: ReadonlySet<UserId>,
  households: HouseholdMap,
  known: ReadonlySet<HouseholdId> | undefined,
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
  const householdId = expense.paidByHouseholdId
  if (householdId !== null) {
    if (known && !known.has(householdId)) {
      return { type: 'unknown_household', expenseId, householdId }
    }
    // Pertencer ao núcleo implica que ele tem ao menos 1 membro (o próprio pagador).
    if (households.get(expense.paidBy) !== householdId) {
      return { type: 'payer_not_in_household', expenseId, userId: expense.paidBy, householdId }
    }
  }
  const extra = validExtraPeople(expense.extraPeople)
  if (extra === null) {
    return { type: 'invalid_extra_people', expenseId, value: expense.extraPeople ?? 0 }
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
  // Sem pessoas de fora, soma = total; com elas, a parte de fora (total − soma) não é negativa.
  if (extra === 0 ? sum !== BigInt(expense.amountCents) : sum > BigInt(expense.amountCents)) {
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
 * Parte das pessoas fora do app numa despesa gravada: total − soma das partes. Zero sem pessoas
 * de fora. Para despesas já validadas pelo banco ou por `computeBalancesFromStored`.
 */
export function outsideShareCents(expense: Pick<StoredExpense, 'amountCents' | 'shares'>): number {
  return expense.amountCents - expense.shares.reduce((sum, share) => sum + share.amountCents, 0)
}

/**
 * Distribui `total` igualmente entre `ids` (em ordem crescente de id); o resto de centavos vai
 * 1 a 1 para os primeiros. A soma é exatamente `total`.
 */
export function splitPaid(total: bigint, ids: readonly UserId[]): [UserId, bigint][] {
  const count = BigInt(ids.length)
  const base = total / count
  const rest = Number(total % count)
  return ids.map((id, index): [UserId, bigint] => [id, base + (index < rest ? 1n : 0n)])
}

/**
 * Saldo por pessoa a partir das partes GRAVADAS (fonte de verdade); nunca redivide.
 * Partes válidas fora do padrão (ex.: `equal` gravado como [0, 1, 1]) são respeitadas.
 * Valida só as regras do servidor: total e acertos em 1..10^12, partes em 0..10^12, até 100
 * partes, soma das partes = total, participantes e pagador membros, sem duplicados.
 *
 * Conta conjunta: com `paidByHouseholdId`, o valor PAGO é distribuído igualmente entre os
 * membros atuais do núcleo (resto 1 a 1 em ordem crescente de id); as partes devidas não mudam.
 * Valida que o núcleo existe (se `knownHouseholdIds` vier) e que `paidBy` pertence a ele.
 *
 * Pessoas fora do app (`extraPeople`): a parte delas (total − soma das partes) fica por conta de
 * quem pagou, em `outsideCents` (na conta conjunta, dividida entre o núcleo como o valor pago).
 *
 * Saldo = pago − devido − fora do app + acertos pagos − acertos recebidos (positivo = a receber).
 * Quem RECEBE um acerto já foi reembolsado (a receber diminui); quem PAGA reduz a dívida.
 * Soma de todos os saldos = 0. Resultado ordenado por id. Falha no primeiro erro de domínio.
 * Ids repetidos de despesa ou de acerto falham com `duplicate_id`.
 *
 * Só acertos CONFIRMADOS entram no saldo: um acerto com `pending: true` é ignorado (a soma
 * continua zero); valor, id repetido e pagador = recebedor ainda são validados, mas a pertença à
 * viagem não (o recebedor pode ter saído). A lista de pendentes sai de `pendingSettlements`.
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
    memberIds.map((id) => [id, { paid: 0n, owed: 0n, outside: 0n, received: 0n, sent: 0n }]),
  )

  const expenseIds = new Set<string>()
  for (const expense of input.expenses) {
    if (expenseIds.has(expense.id)) return err({ type: 'duplicate_id', id: expense.id })
    expenseIds.add(expense.id)
    const invalid = validateStoredExpense(
      expense,
      memberSet,
      input.households,
      input.knownHouseholdIds,
    )
    if (invalid) return err(invalid)
    const outside = BigInt(outsideShareCents(expense))
    if (expense.paidByHouseholdId === null) {
      const payer = must(totals.get(expense.paidBy), 'pagador validado sem totais')
      payer.paid += BigInt(expense.amountCents)
      payer.outside += outside
    } else {
      const payers = membersOfHousehold(expense.paidByHouseholdId, memberIds, input.households)
      for (const [userId, cents] of splitPaid(BigInt(expense.amountCents), payers)) {
        must(totals.get(userId), 'membro do núcleo sem totais').paid += cents
      }
      for (const [userId, cents] of splitPaid(outside, payers)) {
        must(totals.get(userId), 'membro do núcleo sem totais').outside += cents
      }
    }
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
    // Pendente: não mexe nos saldos até o recebedor confirmar; por isso quem já saiu da viagem
    // não derruba o cálculo (o owner confirma por ele). Valor, ids e "para si mesmo" valem igual.
    if (s.pending === true) continue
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
    const balance = t.paid - t.owed - t.outside - t.received + t.sent
    if (![t.paid, t.owed, t.outside, t.received, t.sent, balance].every(isSafeBigInt)) {
      return err({ type: 'balance_overflow', userId })
    }
    balances.push({
      userId,
      paidCents: Number(t.paid),
      owedCents: Number(t.owed),
      outsideCents: Number(t.outside),
      settlementsReceivedCents: Number(t.received),
      settlementsPaidCents: Number(t.sent),
      balanceCents: Number(balance),
    })
  }
  return ok(balances)
}
