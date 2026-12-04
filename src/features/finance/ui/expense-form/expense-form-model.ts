import {
  buildExpenseSplitsPayload,
  err,
  membersOfHousehold,
  splitPaid,
  MAX_CENTS,
  MAX_EXTRA_PEOPLE,
  MAX_SHARES,
  MAX_SPLITS,
  ok,
  splitExpense,
  type Expense,
  type ExpenseSplitPayloadItem,
  type ParticipantRef,
  type Result,
  type SplitError,
  type SplitPart,
  type TripContext,
} from '@/features/finance'
import { compareIds } from '@/features/finance/cents'
import {
  isExpenseCategory,
  type ExpenseCategory,
  type MemberView,
} from '@/features/finance/data/finance-api'
import { parseDateOnly, toDateOnly, tripDateWindow } from '@/lib/dates'
import { formatCents, parseMoneyToCents } from '@/lib/money'

export const SPLIT_MODES = ['equal', 'by_amount', 'by_share'] as const
export type SplitModeValue = (typeof SPLIT_MODES)[number]

export const DESCRIPTION_MAX = 200

/** Campos de uma pessoa na divisão, como o formulário os guarda (strings). */
export interface ParticipantRaw {
  included: boolean
  amount: string
  shares: string
}

/** Valores do formulário de despesa, como digitados. */
export interface ExpenseFormRaw {
  description: string
  amount: string
  category: string
  spentOn: string
  paidBy: string
  /** Conta conjunta: id do núcleo pagador; vazio quando uma pessoa paga. */
  paidByHouseholdId: string
  splitMode: SplitModeValue
  /** Por `userId`. */
  participants: Record<string, ParticipantRaw>
  /** Pessoas fora do app na divisão igual, como digitado (vazio = 0). Ignorado nos outros modos. */
  extraPeople: string
}

/** Erro de um campo; `path` segue a forma dos valores (ex.: `['participants', id, 'amount']`). */
export interface FormIssue {
  path: string[]
  message: string
}

/** O que o formulário precisa saber da viagem para validar e dividir. */
export interface ExpenseRules {
  tripStart: string
  tripEnd: string
  currency: string
  ctx: TripContext
}

export const SHARES_MESSAGE = `Use um número inteiro de 1 a ${String(MAX_SHARES)}.`
/** Até 2 dígitos (0 a `MAX_EXTRA_PEOPLE`). */
export const EXTRA_PEOPLE_MAX_LENGTH = 2
export const EXTRA_PEOPLE_MESSAGE = `Use um número inteiro de 0 a ${String(MAX_EXTRA_PEOPLE)}.`
export const MONEY_FORMAT_MESSAGE = 'Use só números, com vírgula para os centavos (ex.: 1.500,00).'

// ---------------------------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------------------------

/** Hoje (fuso local) se cair dentro da viagem; senão o início da viagem. */
export function defaultSpentOn(today: Date, tripStart: string, tripEnd: string): string {
  const value = toDateOnly(today)
  return value >= tripStart && value <= tripEnd ? value : tripStart
}

// ---------------------------------------------------------------------------------------------
// Valores iniciais
// ---------------------------------------------------------------------------------------------

export function emptyParticipants(
  memberIds: readonly string[],
  included: boolean,
): Record<string, ParticipantRaw> {
  return Object.fromEntries(
    memberIds.map((id) => [id, { included, amount: '', shares: '1' } satisfies ParticipantRaw]),
  )
}

// ---------------------------------------------------------------------------------------------
// Montagem do que o motor espera
// ---------------------------------------------------------------------------------------------

export function includedIds(raw: ExpenseFormRaw, ctx: TripContext): string[] {
  return ctx.members.filter((id) => raw.participants[id]?.included === true)
}

function parseShares(value: string): number | null {
  const text = value.trim()
  if (!/^\d{1,6}$/.test(text)) return null
  const shares = Number(text)
  return shares >= 1 && shares <= MAX_SHARES ? shares : null
}

/** Pessoas fora do app: vazio conta como zero; senão inteiro de 0 a `MAX_EXTRA_PEOPLE`. */
export function parseExtraPeople(value: string): number | null {
  const text = value.trim()
  if (text === '') return 0
  if (!/^\d{1,2}$/.test(text)) return null
  const count = Number(text)
  return count <= MAX_EXTRA_PEOPLE ? count : null
}

/** Valor por pessoa em "Por valor": vazio conta como zero (o banco aceita partes de zero). */
function parsePersonAmount(value: string): number | null {
  return value.trim() === '' ? 0 : parseMoneyToCents(value)
}

function engineExpense(
  raw: ExpenseFormRaw,
  ctx: TripContext,
  expenseId: string,
  amountCents: number,
  issues: FormIssue[],
): Expense {
  const base = {
    id: expenseId,
    paidBy: raw.paidBy,
    paidByHouseholdId: raw.paidByHouseholdId === '' ? null : raw.paidByHouseholdId,
    amountCents,
  }
  const ids = includedIds(raw, ctx)

  if (raw.splitMode === 'by_amount') {
    const participants: { userId: string; amountCents: number }[] = []
    for (const userId of ids) {
      const cents = parsePersonAmount(raw.participants[userId]?.amount ?? '')
      if (cents === null) {
        issues.push({ path: ['participants', userId, 'amount'], message: MONEY_FORMAT_MESSAGE })
      } else {
        participants.push({ userId, amountCents: cents })
      }
    }
    return { ...base, splitMode: 'by_amount', participants }
  }

  if (raw.splitMode === 'by_share') {
    const participants: (ParticipantRef & { shares: number })[] = []
    for (const userId of ids) {
      const shares = parseShares(raw.participants[userId]?.shares ?? '')
      if (shares === null) {
        issues.push({ path: ['participants', userId, 'shares'], message: SHARES_MESSAGE })
      } else {
        participants.push({ kind: 'person', userId, shares })
      }
    }
    return { ...base, splitMode: 'by_share', participants }
  }

  const participants: ParticipantRef[] = ids.map((userId) => ({ kind: 'person', userId }))
  const extraPeople = parseExtraPeople(raw.extraPeople)
  if (extraPeople === null) {
    issues.push({ path: ['extraPeople'], message: EXTRA_PEOPLE_MESSAGE })
  }
  return { ...base, splitMode: 'equal', participants, extraPeople: extraPeople ?? 0 }
}

/**
 * Converte os campos digitados no `Expense` do motor. Só olha total, pagador e divisão
 * (data, descrição e categoria são validadas à parte). Devolve todos os problemas de formato.
 */
export function buildEngineExpense(
  raw: ExpenseFormRaw,
  ctx: TripContext,
  expenseId = 'nova',
): Result<Expense, FormIssue[]> {
  const issues: FormIssue[] = []
  const amountCents = parseMoneyToCents(raw.amount)
  if (amountCents === null) {
    issues.push({
      path: ['amount'],
      message: raw.amount.trim() === '' ? 'Digite o valor da despesa.' : MONEY_FORMAT_MESSAGE,
    })
  }
  const expense = engineExpense(raw, ctx, expenseId, amountCents ?? 0, issues)
  return issues.length > 0 ? err(issues) : ok(expense)
}

/** Traduz um erro do motor para a mensagem do campo certo. */
export function splitErrorToIssue(error: SplitError, rules: ExpenseRules): FormIssue {
  const money = (cents: number) => formatCents(cents, rules.currency)
  switch (error.type) {
    case 'empty_participants':
      return { path: ['participants'], message: 'Escolha ao menos uma pessoa para dividir.' }
    case 'duplicate_participant':
    case 'not_member':
    case 'unknown_household':
      return {
        path: ['participants'],
        message: 'Há alguém inválido na divisão. Atualize a página e tente de novo.',
      }
    case 'payer_not_member':
    case 'payer_not_in_household':
      return { path: ['paidBy'], message: 'Escolha quem pagou entre as pessoas da viagem.' }
    case 'amount_mismatch': {
      const diff = error.expectedCents - error.actualCents
      const summary = `As partes somam ${money(error.actualCents)}, mas o total é ${money(error.expectedCents)}.`
      return {
        path: ['participants'],
        message:
          diff > 0 ? `${summary} Falta ${money(diff)}.` : `${summary} Sobra ${money(-diff)}.`,
      }
    }
    case 'invalid_shares':
      return { path: ['participants', error.subject, 'shares'], message: SHARES_MESSAGE }
    case 'invalid_amount':
      return error.userId === null
        ? { path: ['amount'], message: 'O valor precisa ser maior que zero.' }
        : {
            path: ['participants', error.userId, 'amount'],
            message: 'O valor desta pessoa é inválido.',
          }
    case 'overflow':
      return { path: ['amount'], message: `O valor passa do limite de ${money(MAX_CENTS)}.` }
    case 'invalid_extra_people':
      return { path: ['extraPeople'], message: EXTRA_PEOPLE_MESSAGE }
    case 'too_many_participants':
      return {
        path: ['participants'],
        message: `Uma despesa pode ter no máximo ${String(MAX_SPLITS)} pessoas.`,
      }
  }
}

// ---------------------------------------------------------------------------------------------
// Conta conjunta
// ---------------------------------------------------------------------------------------------

/**
 * Titular (`paid_by`) ao escolher a conta conjunta de um núcleo: o usuário atual se ele está no
 * núcleo; senão o primeiro membro do núcleo por id. `null` se o núcleo não tem membros.
 */
export function payerForHousehold(
  householdId: string,
  members: readonly MemberView[],
  currentUserId: string,
): string | null {
  const ids = members
    .filter((member) => member.householdId === householdId)
    .map((member) => member.userId)
    .sort(compareIds)
  return ids.includes(currentUserId) ? currentUserId : (ids[0] ?? null)
}

/**
 * Despesa conjunta sem dívida entre os membros do núcleo: a prévia está ok e, para cada pessoa,
 * a parte devida é igual à parte paga (mesma distribuição do motor: `splitPaid`). Quem está
 * fora do núcleo só entra se não deve nada.
 */
export function jointHasNoDebt(
  raw: ExpenseFormRaw,
  ctx: TripContext,
  preview: SplitPreview,
): boolean {
  if (raw.paidByHouseholdId === '' || preview.kind !== 'ok') return false
  const total = parseMoneyToCents(raw.amount)
  if (total === null) return false
  const owners = membersOfHousehold(raw.paidByHouseholdId, ctx.members, ctx.households)
  if (owners.length === 0) return false
  const sortedOwners = [...owners].sort(compareIds)
  const paid = new Map(splitPaid(BigInt(total), sortedOwners))
  const owed = new Map(preview.parts.map((part) => [part.userId, BigInt(part.amountCents)]))
  // A parte das pessoas de fora fica com a conta conjunta, dividida como o valor pago.
  for (const [id, cents] of splitPaid(BigInt(preview.outsideCents), sortedOwners)) {
    owed.set(id, (owed.get(id) ?? 0n) + cents)
  }
  for (const id of new Set([...paid.keys(), ...owed.keys()])) {
    if ((paid.get(id) ?? 0n) !== (owed.get(id) ?? 0n)) return false
  }
  return true
}

// ---------------------------------------------------------------------------------------------
// Prévia
// ---------------------------------------------------------------------------------------------

export type SplitPreview =
  /** Falta algo para calcular (ex.: valor vazio). `hint` explica. */
  | { kind: 'incomplete'; hint: string }
  | { kind: 'error'; message: string }
  /**
   * `extraPeople`/`outsideCents`: pessoas fora do app (só na divisão igual) e a parte delas
   * somada (total − soma das partes); zero quando não há.
   */
  | { kind: 'ok'; parts: SplitPart[]; extraPeople: number; outsideCents: number }

/** Em "Por valor": quanto falta (positivo) ou sobra (negativo) para fechar o total. */
export function amountDifference(raw: ExpenseFormRaw, ctx: TripContext): number | null {
  const total = parseMoneyToCents(raw.amount)
  if (total === null) return null
  let allocated = 0
  for (const id of includedIds(raw, ctx)) {
    const cents = parsePersonAmount(raw.participants[id]?.amount ?? '')
    if (cents === null) return null
    allocated += cents
  }
  return total - allocated
}

/** Prévia ao vivo: usa a mesma função do motor (`splitExpense`) que gera o que será gravado. */
export function previewSplit(raw: ExpenseFormRaw, rules: ExpenseRules): SplitPreview {
  if (parseMoneyToCents(raw.amount) === null) {
    return { kind: 'incomplete', hint: 'Digite o valor para ver quanto cabe a cada um.' }
  }
  if (includedIds(raw, rules.ctx).length === 0) {
    return { kind: 'incomplete', hint: 'Escolha ao menos uma pessoa para dividir.' }
  }
  const built = buildEngineExpense(raw, rules.ctx)
  if (!built.ok) {
    return { kind: 'incomplete', hint: built.error[0]?.message ?? 'Confira os campos da divisão.' }
  }
  const result = splitExpense(built.value, rules.ctx)
  if (!result.ok) return { kind: 'error', message: splitErrorToIssue(result.error, rules).message }
  const extraPeople = built.value.splitMode === 'equal' ? (built.value.extraPeople ?? 0) : 0
  const allocated = result.value.reduce((sum, part) => sum + part.amountCents, 0)
  return {
    kind: 'ok',
    parts: result.value,
    extraPeople,
    outsideCents: built.value.amountCents - allocated,
  }
}

// ---------------------------------------------------------------------------------------------
// Validação completa (usada pelo schema)
// ---------------------------------------------------------------------------------------------

/** Despesa validada, pronta para virar `ExpenseInput`. */
export interface ParsedExpense {
  description: string
  amountCents: number
  category: ExpenseCategory
  spentOn: string
  paidBy: string
  /** Conta conjunta: núcleo pagador; `null` quando uma pessoa paga. */
  paidByHouseholdId: string | null
  splitMode: SplitModeValue
  /** Saída de `buildExpenseSplitsPayload` (o `p_splits` da RPC). */
  splits: ExpenseSplitPayloadItem[]
  /** Pessoas fora do app (`p_extra_people`); 0 fora da divisão igual. */
  extraPeople: number
}

function validateDate(raw: ExpenseFormRaw, rules: ExpenseRules): FormIssue | null {
  if (raw.spentOn === '' || parseDateOnly(raw.spentOn) === null) {
    return { path: ['spentOn'], message: 'Escolha uma data válida.' }
  }
  const bounds = tripDateWindow(rules.tripStart, rules.tripEnd)
  if (bounds && (raw.spentOn < bounds.min || raw.spentOn > bounds.max)) {
    return {
      path: ['spentOn'],
      message: 'A data precisa estar entre 1 ano antes do início e 1 ano depois do fim da viagem.',
    }
  }
  return null
}

export function validateExpenseForm(
  raw: ExpenseFormRaw,
  rules: ExpenseRules,
  expenseId = 'nova',
): { ok: true; value: ParsedExpense } | { ok: false; issues: FormIssue[] } {
  const issues: FormIssue[] = []

  const description = raw.description.trim()
  if (description === '') {
    issues.push({ path: ['description'], message: 'Descreva a despesa.' })
  } else if (description.length > DESCRIPTION_MAX) {
    issues.push({
      path: ['description'],
      message: `Use no máximo ${String(DESCRIPTION_MAX)} caracteres.`,
    })
  }

  const dateIssue = validateDate(raw, rules)
  if (dateIssue) issues.push(dateIssue)

  if (!rules.ctx.members.includes(raw.paidBy)) {
    issues.push({ path: ['paidBy'], message: 'Escolha quem pagou.' })
  } else if (
    raw.paidByHouseholdId !== '' &&
    rules.ctx.households.get(raw.paidBy) !== raw.paidByHouseholdId
  ) {
    issues.push({
      path: ['paidBy'],
      message: 'Escolha quem pagou entre as pessoas da conta conjunta.',
    })
  }

  const category = isExpenseCategory(raw.category) ? raw.category : null
  if (category === null) {
    issues.push({ path: ['category'], message: 'Escolha uma categoria da lista.' })
  }

  let splits: ExpenseSplitPayloadItem[] = []
  let extraPeople = 0
  const built = buildEngineExpense(raw, rules.ctx, expenseId)
  if (!built.ok) {
    issues.push(...built.error)
  } else if (includedIds(raw, rules.ctx).length === 0) {
    issues.push({ path: ['participants'], message: 'Escolha ao menos uma pessoa para dividir.' })
  } else {
    const payload = buildExpenseSplitsPayload(built.value, rules.ctx)
    if (built.value.splitMode === 'equal') extraPeople = built.value.extraPeople ?? 0
    if (payload.ok) splits = payload.value
    else if (rules.ctx.members.includes(raw.paidBy)) {
      issues.push(splitErrorToIssue(payload.error, rules))
    }
  }

  if (issues.length > 0 || category === null) return { ok: false, issues }
  return {
    ok: true,
    value: {
      description,
      amountCents: parseMoneyToCents(raw.amount) ?? 0,
      category,
      spentOn: raw.spentOn,
      paidBy: raw.paidBy,
      paidByHouseholdId: raw.paidByHouseholdId === '' ? null : raw.paidByHouseholdId,
      splitMode: raw.splitMode,
      splits,
      extraPeople,
    },
  }
}
