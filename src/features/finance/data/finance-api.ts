import { chunkSettlementAmount } from '@/features/finance'
import type { ExpenseSplitPayloadItem, Settlement, StoredExpense } from '@/features/finance'
import { byRoleThenJoined, resolveDisplayName } from '@/features/members/members-api'
import type { MemberRole } from '@/features/members/roles'
import { assertComplete } from '@/lib/incomplete-data'
import { runWrite, type RawWriteResult } from '@/lib/supabase-write'
import type { FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { parseFinanceError, type FinanceErrorKey } from './finance-errors'

export const EXPENSE_CATEGORIES = [
  'hospedagem',
  'transporte',
  'alimentacao',
  'passeios',
  'compras',
  'outros',
] as const

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]
export type SplitMode = Database['public']['Enums']['expense_split_mode']
export type HouseholdKind = Database['public']['Enums']['household_kind']

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category === value)
}

// ---------------------------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------------------------

export interface MemberView {
  userId: string
  role: MemberRole
  displayName: string
  /** Núcleo (casal/família); `null` = a pessoa conta sozinha. */
  householdId: string | null
  /** ISO 8601 */
  joinedAt: string
}

export interface HouseholdView {
  id: string
  /** Nome para exibir: o escolhido ou, sem nome, as pessoas do grupo ("Ana e Beto"). */
  name: string
  /** Nome gravado; `null` quando o grupo não tem nome (a tela usa as pessoas). */
  customName: string | null
  kind: HouseholdKind
}

const KIND_EMPTY_LABEL: Record<HouseholdKind, string> = {
  couple: 'Casal sem pessoas',
  family: 'Família sem pessoas',
}

/** "Ana", "Ana e Beto", "Ana, Beto e Caio". */
function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1) ?? ''}`
}

/** Nome de exibição de um grupo sem nome: as pessoas dele, na ordem da lista de membros. */
export function householdLabel(
  household: { customName: string | null; kind: HouseholdKind; id: string },
  members: readonly Pick<MemberView, 'householdId' | 'displayName'>[],
): string {
  if (household.customName !== null) return household.customName
  const names = members
    .filter((member) => member.householdId === household.id)
    .map((member) => member.displayName)
  return names.length > 0 ? joinNames(names) : KIND_EMPTY_LABEL[household.kind]
}

/** Despesa no formato do motor (`StoredExpense`) mais os metadados de exibição. */
export interface ExpenseView extends StoredExpense {
  description: string
  category: ExpenseCategory
  /** YYYY-MM-DD */
  spentOn: string
  splitMode: SplitMode
  /** Cotas por pessoa; só em `by_share`, senão `null`. */
  sharesPerUser: Readonly<Record<string, number>> | null
  /** ISO 8601 */
  createdAt: string
  /** ISO 8601 */
  updatedAt: string
  createdBy: string | null
  updatedBy: string | null
}

/** Acerto gravado (`Settlement` do motor) mais os metadados de exibição. */
export interface SettlementView extends Settlement {
  /** Pendente = o recebedor ainda não confirmou (`confirmed_at` nulo); não conta nos saldos. */
  pending: boolean
  /** ISO 8601; `null` enquanto pendente. */
  confirmedAt: string | null
  /** YYYY-MM-DD */
  paidAt: string
  note: string | null
  createdBy: string | null
  /** ISO 8601 */
  createdAt: string
}

/** Membros com núcleo e os núcleos da viagem (aba Pessoas e parte do snapshot financeiro). */
export interface HouseholdsSnapshot {
  members: MemberView[]
  households: HouseholdView[]
}

export interface FinanceSnapshot extends HouseholdsSnapshot {
  /** Da mais recente (`spent_on`, depois `created_at`) para a mais antiga. */
  expenses: ExpenseView[]
  /** Do mais recente (`paid_at`) para o mais antigo. */
  settlements: SettlementView[]
}

export const EXPENSE_SELECT =
  'id,paid_by,paid_by_household_id,amount_cents,description,category,spent_on,split_mode,extra_people,created_at,updated_at,created_by,updated_by,expense_splits(user_id,amount_cents,shares)'

const COUNT_EXACT = { count: 'exact' } as const

export const SETTLEMENT_SELECT =
  'id,from_user_id,to_user_id,amount_cents,paid_at,note,created_by,created_at,confirmed_at'

/**
 * Lê membros (com núcleo) e núcleos em duas requisições paralelas. Lança em qualquer falha.
 */
export async function fetchHouseholdsSnapshot(
  client: TripbookClient,
  tripId: string,
): Promise<HouseholdsSnapshot> {
  const [members, households] = await Promise.all([
    client
      .from('trip_members')
      .select('user_id, role, joined_at, household_id, profiles(display_name)', COUNT_EXACT)
      .eq('trip_id', tripId),
    client
      .from('trip_households')
      .select('id, name, kind', COUNT_EXACT)
      .eq('trip_id', tripId)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
  ])
  if (members.error) throw new Error('Falha ao buscar as pessoas', { cause: members.error })
  if (households.error) throw new Error('Falha ao buscar os grupos', { cause: households.error })
  // Saldo calculado com lista cortada (limite de 1000 linhas do PostgREST) estaria errado.
  assertComplete(members, 'as pessoas')
  assertComplete(households, 'os grupos')

  // Núcleo que não veio na leitura (apagado entre as requisições paralelas, por exemplo) conta
  // como "sem núcleo": nunca exibimos o nome de outro grupo nem deixamos o select sem opção.
  const knownHouseholds = new Set(households.data.map((row) => row.id))

  const memberViews = members.data
    .map((row): MemberView => ({
      userId: row.user_id,
      role: row.role,
      displayName: resolveDisplayName(row.profiles),
      householdId:
        row.household_id !== null && knownHouseholds.has(row.household_id)
          ? row.household_id
          : null,
      joinedAt: row.joined_at,
    }))
    .sort(byRoleThenJoined)

  return {
    members: memberViews,
    households: households.data.map((row): HouseholdView => {
      const base = { id: row.id, customName: row.name, kind: row.kind }
      return { ...base, name: householdLabel(base, memberViews) }
    }),
  }
}

/**
 * Lê membros, núcleos, despesas (com partes, num único select com embed) e acertos.
 * São quatro requisições em paralelo, não uma transação: use `retry`/Realtime para reconciliar.
 * Lança em qualquer falha (o `useAsyncResource` mostra o estado de erro).
 */
export async function fetchFinanceSnapshot(
  client: TripbookClient,
  tripId: string,
): Promise<FinanceSnapshot> {
  const [people, expenses, settlements] = await Promise.all([
    fetchHouseholdsSnapshot(client, tripId),
    client
      .from('expenses')
      .select(EXPENSE_SELECT, COUNT_EXACT)
      .eq('trip_id', tripId)
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false }),
    client
      .from('settlements')
      .select(SETTLEMENT_SELECT, COUNT_EXACT)
      .eq('trip_id', tripId)
      .order('paid_at', { ascending: false })
      .order('created_at', { ascending: false }),
  ])
  if (expenses.error) throw new Error('Falha ao buscar as despesas', { cause: expenses.error })
  if (settlements.error) throw new Error('Falha ao buscar os acertos', { cause: settlements.error })
  // Saldo calculado com lista cortada (limite de 1000 linhas do PostgREST) estaria errado.
  assertComplete(expenses, 'as despesas')
  assertComplete(settlements, 'os acertos')

  return {
    ...people,
    expenses: expenses.data.map((row): ExpenseView => ({
      id: row.id,
      paidBy: row.paid_by,
      // Núcleo apagado entre as leituras paralelas: o motor recusa (erro transitório) e a tela refaz a busca.
      paidByHouseholdId: row.paid_by_household_id,
      amountCents: row.amount_cents,
      shares: row.expense_splits.map((split) => ({
        userId: split.user_id,
        amountCents: split.amount_cents,
      })),
      description: row.description,
      category: isExpenseCategory(row.category) ? row.category : 'outros',
      spentOn: row.spent_on,
      splitMode: row.split_mode,
      extraPeople: row.extra_people,
      sharesPerUser:
        row.split_mode === 'by_share'
          ? Object.fromEntries(
              row.expense_splits.flatMap((split) =>
                split.shares === null ? [] : [[split.user_id, split.shares] as const],
              ),
            )
          : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      createdBy: row.created_by,
      updatedBy: row.updated_by,
    })),
    settlements: settlements.data.map((row): SettlementView => ({
      id: row.id,
      fromUserId: row.from_user_id,
      toUserId: row.to_user_id,
      amountCents: row.amount_cents,
      // Só `null` é pendente: o banco confirma as linhas antigas e as registradas pelo recebedor.
      pending: row.confirmed_at === null,
      confirmedAt: row.confirmed_at ?? null,
      paidAt: row.paid_at,
      note: row.note,
      createdBy: row.created_by,
      createdAt: row.created_at,
    })),
  }
}

// ---------------------------------------------------------------------------------------------
// Escritas
// ---------------------------------------------------------------------------------------------

export type FinanceFailure = { ok: false; reason: FailureReason; code: FinanceErrorKey }
export type FinanceWriteResult = { ok: true } | FinanceFailure
export type FinanceCreateResult = { ok: true; id: string } | FinanceFailure
export type CreateSettlementsResult = { ok: true; ids: string[] } | FinanceFailure

export interface ExpenseInput {
  /** Pessoa que pagou; numa conta conjunta, um membro do núcleo pagador. */
  paidBy: string
  /** Conta conjunta: núcleo pagador; `null` quando uma pessoa paga. Sempre enviado à RPC. */
  paidByHouseholdId: string | null
  /** Centavos, inteiro positivo. */
  amountCents: number
  description: string
  category: ExpenseCategory
  /** YYYY-MM-DD */
  spentOn: string
  splitMode: SplitMode
  /** Saída de `buildExpenseSplitsPayload` do motor. */
  splits: readonly ExpenseSplitPayloadItem[]
  /** Pessoas fora do app (só na divisão igual; 0 nos outros modos). */
  extraPeople: number
}

export interface SettlementInput {
  fromUserId: string
  toUserId: string
  /** Centavos; acima de 10^12 vira várias linhas. */
  amountCents: number
  /** Data LOCAL do usuário, YYYY-MM-DD. */
  paidAt: string
  note?: string | undefined
}

export interface HouseholdInput {
  /** Vazio ou só espaços: o grupo fica sem nome (`null`). */
  name: string
  kind: HouseholdKind
}

/** Nome digitado como o banco guarda: aparado, ou `null` se vazio. */
function storedHouseholdName(name: string): string | null {
  const trimmed = name.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * Executa uma escrita. `onData` converte a resposta no sucesso; devolver `null` (ex.: 0 linhas
 * afetadas, a RLS filtrou tudo sem erro) vira `not_allowed_or_missing`.
 */
function run<T, R extends { ok: true }>(
  context: string,
  write: () => PromiseLike<RawWriteResult<T>>,
  onData: (data: T) => R | null,
): Promise<R | FinanceFailure> {
  return runWrite(context, write, onData, parseFinanceError)
}

/** Escrita que devolve as linhas afetadas (`select(...)`): lista vazia = nada foi alterado. */
function runRows(
  context: string,
  write: () => PromiseLike<RawWriteResult<readonly unknown[]>>,
): Promise<FinanceWriteResult> {
  return run(context, write, (rows): { ok: true } | null => (rows.length > 0 ? { ok: true } : null))
}

function runRpc(
  context: string,
  write: () => PromiseLike<RawWriteResult<string>>,
): Promise<FinanceCreateResult> {
  return run(context, write, (id): { ok: true; id: string } => ({ ok: true, id }))
}

/**
 * Cria a despesa e suas partes (RPC atômica, só owner/editor). Devolve o id.
 * `expenseId` é gerado no cliente (`crypto.randomUUID()`) e reaproveitado em todo reenvio do
 * mesmo formulário: o banco devolve a despesa já gravada em vez de duplicá-la, e recusa com
 * `expense_already_saved` se os dados mudaram desde a tentativa que gravou.
 */
export function createExpense(
  client: TripbookClient,
  tripId: string,
  expenseId: string,
  input: ExpenseInput,
): Promise<FinanceCreateResult> {
  return runRpc('finance:create-expense', () =>
    client.rpc('create_expense', {
      p_expense_id: expenseId,
      p_trip_id: tripId,
      p_paid_by: input.paidBy,
      p_amount_cents: input.amountCents,
      p_description: input.description,
      p_category: input.category,
      p_spent_on: input.spentOn,
      p_split_mode: input.splitMode,
      p_splits: [...input.splits],
      p_paid_by_household_id: input.paidByHouseholdId ?? undefined,
      p_extra_people: input.extraPeople,
    }),
  )
}

/** Substitui os dados e as partes da despesa (RPC atômica, só owner/editor). */
export function updateExpense(
  client: TripbookClient,
  expenseId: string,
  input: ExpenseInput,
): Promise<FinanceCreateResult> {
  return runRpc('finance:update-expense', () =>
    client.rpc('update_expense', {
      p_expense_id: expenseId,
      p_paid_by: input.paidBy,
      p_amount_cents: input.amountCents,
      p_description: input.description,
      p_category: input.category,
      p_spent_on: input.spentOn,
      p_split_mode: input.splitMode,
      p_splits: [...input.splits],
      // null = pessoa. O tipo gerado do parâmetro não aceita null, então ele é omitido do JSON
      // (undefined); o default da RPC é null e o update grava null: efeito idêntico.
      p_paid_by_household_id: input.paidByHouseholdId ?? undefined,
      p_extra_people: input.extraPeople,
    }),
  )
}

export function deleteExpense(
  client: TripbookClient,
  tripId: string,
  expenseId: string,
): Promise<FinanceWriteResult> {
  return runRows('finance:delete-expense', () =>
    client.from('expenses').delete().eq('trip_id', tripId).eq('id', expenseId).select('id'),
  )
}

/** Máximo de linhas (fatias de 10^12 centavos) que um único acerto pode gerar. */
export const MAX_SETTLEMENT_CHUNKS = 10

/**
 * Registra "from pagou to". Valores acima do limite do banco (10^12) são fatiados com
 * `chunkSettlementAmount` e gravados num único insert (atômico). Devolve os ids criados.
 */
export function createSettlements(
  client: TripbookClient,
  tripId: string,
  input: SettlementInput,
): Promise<CreateSettlementsResult> {
  const chunks = chunkSettlementAmount(input.amountCents)
  // Teto defensivo: um valor absurdo não pode virar milhares de linhas num único insert.
  if (chunks.length === 0 || chunks.length > MAX_SETTLEMENT_CHUNKS) {
    return Promise.resolve({ ok: false, reason: 'server', code: 'invalid_amount' })
  }
  const note = input.note?.trim() || null
  const rows = chunks.map((amountCents) => ({
    trip_id: tripId,
    from_user_id: input.fromUserId,
    to_user_id: input.toUserId,
    amount_cents: amountCents,
    paid_at: input.paidAt,
    note,
  }))
  return run(
    'finance:create-settlements',
    () => client.from('settlements').insert(rows).select('id'),
    (data): { ok: true; ids: string[] } | null =>
      data.length > 0 ? { ok: true, ids: data.map((row) => row.id) } : null,
  )
}

/**
 * O recebedor (ou o owner, se ele saiu da viagem) confirma que recebeu: o acerto passa a contar
 * nos saldos. RPC `confirm_settlement`; o banco decide quem pode. O cliente nunca envia
 * `confirmed_*`. "Não recebi" é `deleteSettlement`.
 */
export function confirmSettlement(
  client: TripbookClient,
  settlementId: string,
): Promise<FinanceWriteResult> {
  return run(
    'finance:confirm-settlement',
    // A RPC não devolve linha; a ausência de erro é o sucesso (data nulo não é falha aqui).
    async () => {
      const { error, status } = await client.rpc('confirm_settlement', {
        p_settlement_id: settlementId,
      })
      return { data: error ? null : true, error, status }
    },
    (): { ok: true } => ({ ok: true }),
  )
}

export function deleteSettlement(
  client: TripbookClient,
  tripId: string,
  settlementId: string,
): Promise<FinanceWriteResult> {
  return runRows('finance:delete-settlement', () =>
    client.from('settlements').delete().eq('trip_id', tripId).eq('id', settlementId).select('id'),
  )
}

export function createHousehold(
  client: TripbookClient,
  tripId: string,
  input: HouseholdInput,
): Promise<FinanceCreateResult> {
  return run(
    'finance:create-household',
    () =>
      client
        .from('trip_households')
        .insert({ trip_id: tripId, name: storedHouseholdName(input.name), kind: input.kind })
        .select('id'),
    (data): { ok: true; id: string } | null => {
      const first = data[0]
      return first ? { ok: true, id: first.id } : null
    },
  )
}

export function renameHousehold(
  client: TripbookClient,
  tripId: string,
  householdId: string,
  name: string,
): Promise<FinanceWriteResult> {
  return runRows('finance:rename-household', () =>
    client
      .from('trip_households')
      .update({ name: storedHouseholdName(name) })
      .eq('trip_id', tripId)
      .eq('id', householdId)
      .select('id'),
  )
}

/** Apaga o núcleo; os membros ficam sem núcleo (o banco zera `household_id`). */
export function deleteHousehold(
  client: TripbookClient,
  tripId: string,
  householdId: string,
): Promise<FinanceWriteResult> {
  return runRows('finance:delete-household', () =>
    client
      .from('trip_households')
      .delete()
      .eq('trip_id', tripId)
      .eq('id', householdId)
      .select('id'),
  )
}

/** Põe o membro num núcleo (ou tira, com `null`). Só a coluna `household_id` é enviada. */
export function setMemberHousehold(
  client: TripbookClient,
  tripId: string,
  userId: string,
  householdId: string | null,
): Promise<FinanceWriteResult> {
  return runRows('finance:set-member-household', () =>
    client
      .from('trip_members')
      .update({ household_id: householdId })
      .eq('trip_id', tripId)
      .eq('user_id', userId)
      .select('user_id'),
  )
}
