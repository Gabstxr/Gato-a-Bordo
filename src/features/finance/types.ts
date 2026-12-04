/**
 * Tipos do motor financeiro. Lógica pura: sem React, Supabase ou rede.
 * Dinheiro sempre em centavos inteiros (`number` seguro), na moeda única da viagem.
 */

export type UserId = string
export type HouseholdId = string

/** Mapa pessoa -> núcleo. Uma pessoa tem no máximo um núcleo; quem não está no mapa é núcleo de si mesmo. */
export type HouseholdMap = ReadonlyMap<UserId, HouseholdId>

/** Contexto fixo da viagem usado para validar e expandir participantes. */
export interface TripContext {
  readonly members: readonly UserId[]
  readonly households: HouseholdMap
}

export type ParticipantRef =
  | { readonly kind: 'person'; readonly userId: UserId }
  | { readonly kind: 'household'; readonly householdId: HouseholdId }

interface ExpenseBase {
  readonly id: string
  /** Uma despesa é sempre paga por UMA pessoa (numa conta conjunta, o titular, membro do núcleo). */
  readonly paidBy: UserId
  /** Conta conjunta: núcleo pagador. Não altera as partes devidas, só quem pagou. */
  readonly paidByHouseholdId?: HouseholdId | null
  readonly amountCents: number
}

export interface EqualExpense extends ExpenseBase {
  readonly splitMode: 'equal'
  readonly participants: readonly ParticipantRef[]
  /**
   * Pessoas fora do app (sem conta) que também entram na divisão: cada uma conta uma cota, mas
   * não vira parte de ninguém. Inteiro de 0 a `MAX_EXTRA_PEOPLE`; ausente = 0.
   */
  readonly extraPeople?: number
}

/** Valor explícito por pessoa (núcleos não se aplicam: o valor é individual). */
export interface ByAmountExpense extends ExpenseBase {
  readonly splitMode: 'by_amount'
  readonly participants: readonly { readonly userId: UserId; readonly amountCents: number }[]
}

/**
 * Cotas inteiras positivas. Para um núcleo, `shares` vale POR MEMBRO
 * (casal com `shares: 1` = 2 cotas no total, 1 por pessoa).
 */
export interface ByShareExpense extends ExpenseBase {
  readonly splitMode: 'by_share'
  readonly participants: readonly (ParticipantRef & { readonly shares: number })[]
}

export type Expense = EqualExpense | ByAmountExpense | ByShareExpense

/** Parte devida por uma pessoa em uma despesa. */
export interface Share {
  readonly userId: UserId
  readonly amountCents: number
}

/**
 * Parte devida por uma pessoa, como sai de `splitExpense`. `shares` só existe em `by_share`
 * (cotas da pessoa; em um núcleo, as cotas do núcleo valem por membro).
 */
export interface SplitPart extends Share {
  readonly shares?: number
}

/** Item de `p_splits` das RPCs `create_expense`/`update_expense` (chaves em snake_case, como no banco). */
export type ExpenseSplitPayloadItem = {
  readonly user_id: UserId
  readonly amount_cents: number
  /** Presente só em `by_share` (1..1000); o servidor rejeita `shares` nos outros modos. */
  readonly shares?: number
}

/** Despesa como está gravada: as partes são a fonte de verdade dos saldos. */
export interface StoredExpense {
  readonly id: string
  /** Pessoa que pagou; numa despesa conjunta, é membro do núcleo pagador (titular). */
  readonly paidBy: UserId
  /**
   * Conta conjunta: núcleo que pagou. Quando preenchido, o valor PAGO é distribuído igualmente
   * entre os membros atuais do núcleo (resto de centavo 1 a 1, em ordem crescente de id);
   * as partes devidas não mudam. `null` = paga a pessoa `paidBy`.
   */
  readonly paidByHouseholdId: HouseholdId | null
  readonly amountCents: number
  readonly shares: readonly Share[]
  /**
   * Pessoas fora do app na divisão igual (`expenses.extra_people`); ausente = 0. Com 0, as
   * partes somam o total. Com mais, somam no máximo o total: a diferença é a parte das pessoas
   * de fora, que fica por conta de quem pagou (ver `computeBalancesFromStored`).
   */
  readonly extraPeople?: number
}

/** Pagamento já feito entre duas pessoas. */
export interface Settlement {
  /** Id do acerto gravado; ids repetidos são rejeitados (`duplicate_id`). */
  readonly id: string
  readonly fromUserId: UserId
  readonly toUserId: UserId
  readonly amountCents: number
  /**
   * Aguardando a confirmação do recebedor. Acerto pendente NÃO entra nos saldos; só passa a
   * contar quando confirmado. Ausente ou `false` = confirmado (linhas antigas já vêm assim).
   */
  readonly pending?: boolean
}

export interface PersonBalance {
  readonly userId: UserId
  readonly paidCents: number
  readonly owedCents: number
  /**
   * Parte de pessoas fora do app nas despesas que esta pessoa pagou (na conta conjunta,
   * dividida entre o núcleo como o valor pago). Ninguém no app a reembolsa.
   */
  readonly outsideCents: number
  readonly settlementsReceivedCents: number
  readonly settlementsPaidCents: number
  /** pago − devido − fora do app − acertos recebidos + acertos pagos. Positivo = a receber. */
  readonly balanceCents: number
}

export interface HouseholdUnitRef {
  /** `household:<id>` ou `person:<userId>` (pessoa sem núcleo). */
  readonly key: string
  readonly householdId: HouseholdId | null
  readonly memberIds: readonly UserId[]
}

export interface HouseholdBalance extends HouseholdUnitRef {
  readonly balanceCents: number
}

export interface Transfer {
  readonly fromUserId: UserId
  readonly toUserId: UserId
  readonly amountCents: number
}

export interface HouseholdTransfer {
  readonly from: HouseholdUnitRef
  readonly to: HouseholdUnitRef
  readonly amountCents: number
}

export type SplitError =
  | { readonly type: 'empty_participants'; readonly expenseId: string }
  | { readonly type: 'duplicate_participant'; readonly expenseId: string; readonly userId: UserId }
  | { readonly type: 'payer_not_member'; readonly expenseId: string; readonly userId: UserId }
  | { readonly type: 'not_member'; readonly expenseId: string; readonly userId: UserId }
  | {
      readonly type: 'unknown_household'
      readonly expenseId: string
      readonly householdId: HouseholdId
    }
  /** `paidBy` de uma despesa conjunta não pertence ao núcleo pagador (ou o núcleo não tem membros). */
  | {
      readonly type: 'payer_not_in_household'
      readonly expenseId: string
      readonly userId: UserId
      readonly householdId: HouseholdId
    }
  | {
      readonly type: 'amount_mismatch'
      readonly expenseId: string
      readonly expectedCents: number
      readonly actualCents: number
    }
  | {
      readonly type: 'invalid_shares'
      readonly expenseId: string
      readonly subject: string
      readonly shares: number
    }
  /** `userId` é null quando o valor inválido é o total da despesa. */
  | {
      readonly type: 'invalid_amount'
      readonly expenseId: string
      readonly userId: UserId | null
      readonly value: number
    }
  | { readonly type: 'overflow'; readonly expenseId: string }
  /** `extraPeople` não é inteiro de 0 a `MAX_EXTRA_PEOPLE`. */
  | { readonly type: 'invalid_extra_people'; readonly expenseId: string; readonly value: number }
  /** `count` é o número de pessoas DEPOIS de expandir os núcleos. */
  | {
      readonly type: 'too_many_participants'
      readonly expenseId: string
      readonly count: number
      readonly max: number
    }

export type SettlementError =
  | { readonly type: 'settlement_invalid_amount'; readonly index: number; readonly value: number }
  | { readonly type: 'settlement_self'; readonly index: number; readonly userId: UserId }
  | { readonly type: 'settlement_not_member'; readonly index: number; readonly userId: UserId }
  | { readonly type: 'settlement_overflow'; readonly index: number }

export type BalanceError =
  | { readonly type: 'balance_overflow'; readonly userId: UserId }
  | { readonly type: 'unbalanced'; readonly sumCents: string }
  | { readonly type: 'invalid_balance'; readonly id: string; readonly value: number }
  | { readonly type: 'duplicate_id'; readonly id: string }

export type FinanceError = SplitError | SettlementError | BalanceError
