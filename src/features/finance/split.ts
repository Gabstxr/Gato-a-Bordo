import {
  checkNonNegativeCents,
  checkPositiveCents,
  compareIds,
  MAX_EXTRA_PEOPLE,
  MAX_SHARES,
  MAX_SPLITS,
} from './cents'
import { membersOfHousehold } from './households'
import { err, ok, type Result } from './result'
import type {
  ByAmountExpense,
  ByShareExpense,
  EqualExpense,
  Expense,
  ExpenseSplitPayloadItem,
  ParticipantRef,
  SplitError,
  SplitPart,
  TripContext,
  UserId,
} from './types'

interface Weighted {
  readonly userId: UserId
  readonly weight: number
}

interface WeightedAmount extends Weighted {
  readonly amountCents: number
}

interface Entry {
  readonly ref: ParticipantRef
  readonly weight: number
}

/**
 * Método do maior resto (Hamilton). `items` já em ordem estável por id; o desempate dos restos
 * usa essa ordem. BigInt porque `total * peso` pode passar de 2^53 (10^12 × 10^5).
 */
export function largestRemainder(totalCents: number, items: readonly Weighted[]): WeightedAmount[] {
  const total = BigInt(totalCents)
  const weightSum = items.reduce((acc, item) => acc + BigInt(item.weight), 0n)
  const rows = items.map((item, index) => ({
    item,
    index,
    floor: (total * BigInt(item.weight)) / weightSum,
    remainder: (total * BigInt(item.weight)) % weightSum,
  }))
  // Sempre 0 ≤ leftover < items.length: cada piso perde menos de 1 centavo.
  const leftover = Number(total - rows.reduce((acc, row) => acc + row.floor, 0n))
  const extra = new Set(
    [...rows]
      .sort((a, b) => {
        if (a.remainder !== b.remainder) return a.remainder > b.remainder ? -1 : 1
        return a.index - b.index
      })
      .slice(0, leftover)
      .map((row) => row.index),
  )
  return rows.map((row) => ({
    ...row.item,
    amountCents: Number(row.floor) + (extra.has(row.index) ? 1 : 0),
  }))
}

/** Expande pessoas/núcleos em pessoas com peso, valida membros e duplicados; ordena por id. */
function expandParticipants(
  expenseId: string,
  entries: readonly Entry[],
  ctx: TripContext,
): Result<Weighted[], SplitError> {
  const members = new Set(ctx.members)
  const seen = new Set<UserId>()
  const out: Weighted[] = []
  const add = (userId: UserId, weight: number): SplitError | null => {
    if (seen.has(userId)) return { type: 'duplicate_participant', expenseId, userId }
    seen.add(userId)
    out.push({ userId, weight })
    return null
  }
  for (const { ref, weight } of entries) {
    if (ref.kind === 'person') {
      if (!members.has(ref.userId))
        return err({ type: 'not_member', expenseId, userId: ref.userId })
      const dup = add(ref.userId, weight)
      if (dup) return err(dup)
    } else {
      const ids = membersOfHousehold(ref.householdId, ctx.members, ctx.households)
      if (ids.length === 0) {
        return err({ type: 'unknown_household', expenseId, householdId: ref.householdId })
      }
      for (const id of ids) {
        const dup = add(id, weight)
        if (dup) return err(dup)
      }
    }
  }
  return ok(out.sort((a, b) => compareIds(a.userId, b.userId)))
}

function tooMany(expenseId: string, count: number): SplitError | null {
  if (count <= MAX_SPLITS) return null
  return { type: 'too_many_participants', expenseId, count, max: MAX_SPLITS }
}

/** Núcleo comum de `equal` e `by_share`: expande, limita a 100 pessoas e reparte por peso. */
function distribute(
  expense: EqualExpense | ByShareExpense,
  entries: readonly Entry[],
  ctx: TripContext,
): Result<WeightedAmount[], SplitError> {
  if (expense.participants.length === 0) {
    return err({ type: 'empty_participants', expenseId: expense.id })
  }
  const expanded = expandParticipants(expense.id, entries, ctx)
  if (!expanded.ok) return expanded
  const tooManyError = tooMany(expense.id, expanded.value.length)
  if (tooManyError) return err(tooManyError)
  return ok(largestRemainder(expense.amountCents, expanded.value))
}

/** `extraPeople` válido (inteiro de 0 a `MAX_EXTRA_PEOPLE`; ausente = 0) ou `null`. */
export function validExtraPeople(value: number | undefined): number | null {
  const extra = value ?? 0
  return Number.isInteger(extra) && extra >= 0 && extra <= MAX_EXTRA_PEOPLE ? extra : null
}

/** Marcador das cotas de pessoas de fora no `largestRemainder`; nunca é id de membro. */
const OUTSIDE = ''

/**
 * Divisão igual. Pessoas fora do app (`extraPeople`) contam uma cota cada, depois dos membros:
 * no desempate do resto de centavos, os membros recebem primeiro. Só as partes dos membros
 * saem no resultado; a parte de fora é o total menos a soma delas.
 */
function splitEqual(expense: EqualExpense, ctx: TripContext): Result<SplitPart[], SplitError> {
  const extra = validExtraPeople(expense.extraPeople)
  if (extra === null) {
    return err({
      type: 'invalid_extra_people',
      expenseId: expense.id,
      value: expense.extraPeople ?? 0,
    })
  }
  if (expense.participants.length === 0) {
    return err({ type: 'empty_participants', expenseId: expense.id })
  }
  const expanded = expandParticipants(
    expense.id,
    expense.participants.map((ref) => ({ ref, weight: 1 })),
    ctx,
  )
  if (!expanded.ok) return expanded
  const tooManyError = tooMany(expense.id, expanded.value.length)
  if (tooManyError) return err(tooManyError)
  const outside = Array.from({ length: extra }, () => ({ userId: OUTSIDE, weight: 1 }))
  const parts = largestRemainder(expense.amountCents, [...expanded.value, ...outside])
  return ok(
    parts
      .slice(0, expanded.value.length)
      .map(({ userId, amountCents }) => ({ userId, amountCents })),
  )
}

function splitByShare(expense: ByShareExpense, ctx: TripContext): Result<SplitPart[], SplitError> {
  const entries: Entry[] = []
  for (const p of expense.participants) {
    if (!Number.isInteger(p.shares) || p.shares < 1 || p.shares > MAX_SHARES) {
      const subject = p.kind === 'person' ? p.userId : p.householdId
      return err({ type: 'invalid_shares', expenseId: expense.id, subject, shares: p.shares })
    }
    const ref: ParticipantRef =
      p.kind === 'person'
        ? { kind: 'person', userId: p.userId }
        : { kind: 'household', householdId: p.householdId }
    entries.push({ ref, weight: p.shares })
  }
  const result = distribute(expense, entries, ctx)
  if (!result.ok) return result
  return ok(
    result.value.map(({ userId, amountCents, weight }) => ({
      userId,
      amountCents,
      shares: weight,
    })),
  )
}

function splitByAmount(
  expense: ByAmountExpense,
  ctx: TripContext,
): Result<SplitPart[], SplitError> {
  if (expense.participants.length === 0) {
    return err({ type: 'empty_participants', expenseId: expense.id })
  }
  const tooManyError = tooMany(expense.id, expense.participants.length)
  if (tooManyError) return err(tooManyError)

  const members = new Set(ctx.members)
  const seen = new Set<UserId>()
  let sum = 0n
  for (const p of expense.participants) {
    if (!members.has(p.userId)) {
      return err({ type: 'not_member', expenseId: expense.id, userId: p.userId })
    }
    if (seen.has(p.userId)) {
      return err({ type: 'duplicate_participant', expenseId: expense.id, userId: p.userId })
    }
    seen.add(p.userId)
    // O banco aceita parte = 0 (basta a soma fechar e o total ser > 0).
    const check = checkNonNegativeCents(p.amountCents)
    if (check === 'overflow') return err({ type: 'overflow', expenseId: expense.id })
    if (check === 'invalid') {
      return err({
        type: 'invalid_amount',
        expenseId: expense.id,
        userId: p.userId,
        value: p.amountCents,
      })
    }
    sum += BigInt(p.amountCents)
  }
  if (sum !== BigInt(expense.amountCents)) {
    // No máximo 100 partes de 10^12: a soma cabe em Number.
    return err({
      type: 'amount_mismatch',
      expenseId: expense.id,
      expectedCents: expense.amountCents,
      actualCents: Number(sum),
    })
  }
  return ok(
    expense.participants
      .map((p) => ({ userId: p.userId, amountCents: p.amountCents }))
      .sort((a, b) => compareIds(a.userId, b.userId)),
  )
}

/**
 * Divide uma despesa em partes por pessoa (ordenadas por id), sempre somando `amountCents`.
 * Serve para MONTAR o que será gravado (ver `buildExpenseSplitsPayload`); os saldos nunca
 * redividem: partem das partes gravadas (`computeBalancesFromStored`).
 * Sem exceções para erros de domínio: devolve `Result`.
 */
export function splitExpense(expense: Expense, ctx: TripContext): Result<SplitPart[], SplitError> {
  const totalCheck = checkPositiveCents(expense.amountCents)
  if (totalCheck === 'overflow') return err({ type: 'overflow', expenseId: expense.id })
  if (totalCheck === 'invalid') {
    return err({
      type: 'invalid_amount',
      expenseId: expense.id,
      userId: null,
      value: expense.amountCents,
    })
  }
  if (!new Set(ctx.members).has(expense.paidBy)) {
    return err({ type: 'payer_not_member', expenseId: expense.id, userId: expense.paidBy })
  }

  switch (expense.splitMode) {
    case 'equal':
      return splitEqual(expense, ctx)
    case 'by_share':
      return splitByShare(expense, ctx)
    case 'by_amount':
      return splitByAmount(expense, ctx)
  }
}

/**
 * Monta `p_splits` das RPCs `create_expense`/`update_expense`: `{ user_id, amount_cents, shares? }[]`.
 * `shares` só vai em `by_share` (o servidor rejeita nos outros modos). Ordenado por `user_id`.
 */
export function buildExpenseSplitsPayload(
  expense: Expense,
  ctx: TripContext,
): Result<ExpenseSplitPayloadItem[], SplitError> {
  const parts = splitExpense(expense, ctx)
  if (!parts.ok) return parts
  return ok(
    parts.value.map((part) =>
      part.shares === undefined
        ? { user_id: part.userId, amount_cents: part.amountCents }
        : { user_id: part.userId, amount_cents: part.amountCents, shares: part.shares },
    ),
  )
}
