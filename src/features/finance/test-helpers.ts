import { computeBalancesFromStored } from './balances'
import { MAX_CENTS, MAX_SHARES } from './cents'
import type { Result } from './result'
import { splitExpense } from './split'
import type {
  Expense,
  FinanceError,
  HouseholdMap,
  ParticipantRef,
  PersonBalance,
  Settlement,
  StoredExpense,
  TripContext,
} from './types'

/** Apenas para testes. */
export function unwrap<T, E>(result: Result<T, E>): T {
  if (!result.ok) throw new Error(`esperava ok, recebeu erro: ${JSON.stringify(result.error)}`)
  return result.value
}

export function ctxOf(
  members: readonly string[],
  households: Readonly<Record<string, string>> = {},
): TripContext {
  return { members, households: new Map(Object.entries(households)) }
}

export function person(userId: string): ParticipantRef {
  return { kind: 'person', userId }
}

export function household(householdId: string): ParticipantRef {
  return { kind: 'household', householdId }
}

/** PRNG determinístico (mulberry32): mesma semente, mesma sequência. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Rng = () => number

export function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

export function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i)
    const a = out[i] as T
    out[i] = out[j] as T
    out[j] = a
  }
  return out
}

export interface Scenario {
  readonly members: string[]
  readonly households: HouseholdMap
  readonly expenses: Expense[]
  readonly settlements: Settlement[]
}

const ALPHABET = 'aAbBzZ09-_'

function randomId(rng: Rng): string {
  let id = ''
  for (let i = randInt(rng, 2, 5); i > 0; i--) id += ALPHABET[randInt(rng, 0, ALPHABET.length - 1)]
  return id
}

function pickSome<T>(rng: Rng, items: readonly T[]): T[] {
  const chosen = shuffled(rng, items).slice(0, randInt(rng, 1, items.length))
  return chosen
}

/** ~15% de totais minúsculos (1..5), ~10% no teto do banco, o resto em faixa realista. */
function randomTotal(rng: Rng): number {
  const roll = rng()
  if (roll < 0.15) return randInt(rng, 1, 5)
  if (roll < 0.25) return randInt(rng, MAX_CENTS - 1000, MAX_CENTS)
  return randInt(rng, 1, 100000)
}

/** Cotas: ~15% chegam até o teto do banco (1000), o resto fica em 1..5. */
function randomShares(rng: Rng): number {
  return rng() < 0.15 ? randInt(rng, 1, MAX_SHARES) : randInt(rng, 1, 5)
}

/** Partes de `by_amount`: ~30% zeradas, ~10% enormes (soma sempre ≤ MAX_CENTS), o resto realista. */
function randomAmountParts(rng: Rng, people: readonly string[]) {
  const cap = Math.floor(MAX_CENTS / people.length)
  const huge = rng() < 0.1
  const small = rng() < 0.15
  const parts = people.map((userId) => {
    let amountCents: number
    if (rng() < 0.3) amountCents = 0
    else if (huge) amountCents = randInt(rng, 1, cap)
    else if (small) amountCents = randInt(rng, 1, 3)
    else amountCents = randInt(rng, 1, 50000)
    return { userId, amountCents }
  })
  // O total precisa ser > 0: se tudo zerou, a primeira pessoa assume um valor.
  if (parts.every((p) => p.amountCents === 0)) {
    return parts.map((p, i) => (i === 0 ? { ...p, amountCents: randInt(rng, 1, 50000) } : p))
  }
  return parts
}

function randomExpense(
  rng: Rng,
  index: number,
  members: readonly string[],
  groups: readonly (readonly string[])[],
  householdIds: readonly (string | null)[],
): Expense {
  const id = `e${index}`
  const paidBy = members[randInt(rng, 0, members.length - 1)] as string
  const mode = randInt(rng, 0, 2)
  // ~35% das despesas de quem tem núcleo são pagas pela conta conjunta do núcleo.
  const payerHousehold = householdIds[groups.findIndex((group) => group.includes(paidBy))] ?? null
  const joint = payerHousehold !== null && rng() < 0.35 ? { paidByHouseholdId: payerHousehold } : {}

  if (mode === 2) {
    const participants = randomAmountParts(rng, pickSome(rng, members))
    const amountCents = participants.reduce((sum, p) => sum + p.amountCents, 0)
    return { id, paidBy, ...joint, amountCents, splitMode: 'by_amount', participants }
  }

  const amountCents = randomTotal(rng)
  const refs: ParticipantRef[] = []
  for (const groupIndex of pickSome(
    rng,
    groups.map((_, i) => i),
  )) {
    const group = groups[groupIndex] as readonly string[]
    const householdId = householdIds[groupIndex] ?? null
    if (householdId !== null && rng() < 0.5) refs.push(household(householdId))
    else for (const userId of pickSome(rng, group)) refs.push(person(userId))
  }
  if (mode === 0) {
    return { id, paidBy, ...joint, amountCents, splitMode: 'equal', participants: refs }
  }
  return {
    id,
    paidBy,
    ...joint,
    amountCents,
    splitMode: 'by_share',
    participants: refs.map((ref) => ({ ...ref, shares: randomShares(rng) })),
  }
}

/**
 * Cenário válido e aleatório: 1 a 8 membros, núcleos (o mapa pode citar ids de fora da viagem),
 * despesas dos 3 modos e acertos. Determinístico para uma mesma semente.
 */
export function generateScenario(rng: Rng): Scenario {
  const ids = new Set<string>()
  const size = rng() < 0.1 ? 1 : randInt(rng, 2, 8)
  while (ids.size < size) ids.add(randomId(rng))
  const members = [...ids]

  const groups: string[][] = []
  const householdIds: (string | null)[] = []
  const households = new Map<string, string>()
  const queue = shuffled(rng, members)
  while (queue.length > 0) {
    const group = queue.splice(0, randInt(rng, 1, 3))
    const asHousehold = group.length > 1 || rng() < 0.3
    const householdId = asHousehold ? `H${groups.length}` : null
    if (householdId !== null) for (const userId of group) households.set(userId, householdId)
    groups.push(group)
    householdIds.push(householdId)
  }
  // Ex-membros: o mapa pode citar quem já saiu da viagem; o motor deve ignorá-los.
  const knownHouseholds = householdIds.filter((id): id is string => id !== null)
  for (let g = randInt(rng, 0, 2); g > 0; g--) {
    const ghostHousehold =
      knownHouseholds.length > 0 && rng() < 0.7
        ? (knownHouseholds[randInt(rng, 0, knownHouseholds.length - 1)] as string)
        : `HX${g}`
    households.set(`ghost${g}`, ghostHousehold)
  }

  const expenses = Array.from({ length: randInt(rng, 0, 12) }, (_, i) =>
    randomExpense(rng, i, members, groups, householdIds),
  )
  const settlements: Settlement[] =
    members.length < 2
      ? []
      : Array.from({ length: randInt(rng, 0, 5) }, (_, i) => {
          const fromIndex = randInt(rng, 0, members.length - 1)
          const toIndex = (fromIndex + randInt(rng, 1, members.length - 1)) % members.length
          return {
            id: `s${i}`,
            fromUserId: members[fromIndex] as string,
            toUserId: members[toIndex] as string,
            amountCents: rng() < 0.05 ? randInt(rng, 1, MAX_CENTS) : randInt(rng, 1, 50000),
          }
        })
  return { members, households, expenses, settlements }
}

/** Mesma entrada lógica com todas as ordens embaralhadas. */
export function shuffleScenario(rng: Rng, s: Scenario): Scenario {
  const expenses = shuffled(rng, s.expenses).map((e): Expense => {
    if (e.splitMode === 'by_amount') return { ...e, participants: shuffled(rng, e.participants) }
    if (e.splitMode === 'equal') return { ...e, participants: shuffled(rng, e.participants) }
    return { ...e, participants: shuffled(rng, e.participants) }
  })
  return {
    members: shuffled(rng, s.members),
    households: new Map(shuffled(rng, [...s.households.entries()])),
    expenses,
    settlements: shuffled(rng, s.settlements),
  }
}

export interface ResplitInput {
  readonly expenses: readonly Expense[]
  readonly settlements: readonly Settlement[]
  readonly members: readonly string[]
  readonly households: HouseholdMap
}

/** Despesas como seriam gravadas: cada uma dividida com `splitExpense`. */
export function toStoredExpenses(
  expenses: readonly Expense[],
  ctx: TripContext,
): Result<StoredExpense[], FinanceError> {
  const stored: StoredExpense[] = []
  for (const expense of expenses) {
    const parts = splitExpense(expense, ctx)
    if (!parts.ok) return parts
    stored.push({
      id: expense.id,
      paidBy: expense.paidBy,
      paidByHouseholdId: expense.paidByHouseholdId ?? null,
      amountCents: expense.amountCents,
      shares: parts.value.map(({ userId, amountCents }) => ({ userId, amountCents })),
      extraPeople: expense.splitMode === 'equal' ? (expense.extraPeople ?? 0) : 0,
    })
  }
  return { ok: true, value: stored }
}

/**
 * Só para testes: divide cada despesa com `splitExpense` (como a UI faria ao gravar) e calcula
 * os saldos a partir dessas partes. Em produção os saldos vêm das partes JÁ gravadas.
 */
export function computeBalancesByResplit(
  input: ResplitInput,
): Result<PersonBalance[], FinanceError> {
  const stored = toStoredExpenses(input.expenses, {
    members: input.members,
    households: input.households,
  })
  if (!stored.ok) return stored
  return computeBalancesFromStored({
    expenses: stored.value,
    settlements: input.settlements,
    members: input.members,
    households: input.households,
  })
}
