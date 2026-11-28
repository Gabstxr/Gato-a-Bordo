import { compareIds, MAX_CENTS } from './cents'
import { householdBalances } from './households'
import { err, must, ok, type Result } from './result'
import type {
  BalanceError,
  HouseholdMap,
  HouseholdTransfer,
  PersonBalance,
  Settlement,
  Transfer,
  UserId,
} from './types'

/**
 * Fatia um valor em blocos de no máximo MAX_CENTS (blocos cheios mais o resto), para registrar
 * uma sugestão maior que o limite do banco. Valor inválido (0, negativo, não inteiro, NaN ou
 * Infinity) devolve lista vazia. A soma dos blocos é sempre o valor original.
 */
export function chunkSettlementAmount(amountCents: number): number[] {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return []
  const chunks: number[] = []
  for (let left = amountCents; left > 0; left -= MAX_CENTS) {
    chunks.push(Math.min(left, MAX_CENTS))
  }
  return chunks
}

/** Acertos aguardando a confirmação do recebedor (não contam nos saldos), na ordem recebida. */
export function pendingSettlements<T extends Settlement>(settlements: readonly T[]): T[] {
  return settlements.filter((settlement) => settlement.pending === true)
}

/** Acertos confirmados (os únicos que contam nos saldos), na ordem recebida. */
export function confirmedSettlements<T extends Settlement>(settlements: readonly T[]): T[] {
  return settlements.filter((settlement) => settlement.pending !== true)
}

/**
 * Pagamento pendente equivalente a uma sugestão: mesmo de→para (qualquer pessoa de `fromIds`
 * para qualquer pessoa de `toIds`; numa sugestão por pessoa, cada lista tem um id). Serve para
 * avisar "aguardando confirmação" sem esconder a sugestão. Devolve o mais antigo na ordem dada.
 */
export function findPendingFor<T extends Settlement>(
  pending: readonly T[],
  fromIds: readonly UserId[],
  toIds: readonly UserId[],
): T | null {
  return (
    pending.find(
      (settlement) =>
        settlement.pending === true &&
        fromIds.includes(settlement.fromUserId) &&
        toIds.includes(settlement.toUserId),
    ) ?? null
  )
}

/** Soma, em centavos, dos pendentes de→para (mesmo critério de `findPendingFor`). */
export function pendingTotalFor(
  pending: readonly Settlement[],
  fromIds: readonly UserId[],
  toIds: readonly UserId[],
): number {
  let total = 0
  for (const settlement of pending) {
    if (
      settlement.pending === true &&
      fromIds.includes(settlement.fromUserId) &&
      toIds.includes(settlement.toUserId)
    ) {
      total += settlement.amountCents
    }
  }
  return total
}

interface Entry {
  readonly id: string
  remaining: number
}

interface RawTransfer {
  readonly from: string
  readonly to: string
  readonly amountCents: number
}

/** Maior valor restante; empate resolvido pelo menor id (independe da ordem de entrada). */
function pickLargest(entries: readonly Entry[]): Entry | null {
  let best: Entry | null = null
  for (const entry of entries) {
    if (
      best === null ||
      entry.remaining > best.remaining ||
      (entry.remaining === best.remaining && compareIds(entry.id, best.id) < 0)
    ) {
      best = entry
    }
  }
  return best
}

/**
 * Núcleo guloso: maior devedor paga ao maior credor o mínimo entre os dois, até zerar.
 * Cada transferência zera ao menos um dos dois lados, então há no máximo n − 1 transferências
 * (n = saldos ≠ 0). Não garante o mínimo absoluto, que é NP-difícil.
 */
function greedyTransfers(
  entries: readonly { readonly id: string; readonly balanceCents: number }[],
): Result<RawTransfer[], BalanceError> {
  let sum = 0n
  const ids = new Set<string>()
  for (const e of entries) {
    if (ids.has(e.id)) return err({ type: 'duplicate_id', id: e.id })
    ids.add(e.id)
    if (!Number.isSafeInteger(e.balanceCents)) {
      return err({ type: 'invalid_balance', id: e.id, value: e.balanceCents })
    }
    sum += BigInt(e.balanceCents)
  }
  if (sum !== 0n) return err({ type: 'unbalanced', sumCents: sum.toString() })

  const debtors: Entry[] = entries
    .filter((e) => e.balanceCents < 0)
    .map((e) => ({ id: e.id, remaining: -e.balanceCents }))
  const creditors: Entry[] = entries
    .filter((e) => e.balanceCents > 0)
    .map((e) => ({ id: e.id, remaining: e.balanceCents }))

  const transfers: RawTransfer[] = []
  for (;;) {
    const debtor = pickLargest(debtors)
    const creditor = pickLargest(creditors)
    const debtorLeft = debtor?.remaining ?? 0
    const creditorLeft = creditor?.remaining ?? 0
    if (debtorLeft === 0 && creditorLeft === 0) break
    // Soma zero garante que os dois lados acabam juntos; um lado só seria bug do motor.
    if (!debtor || !creditor || debtorLeft === 0 || creditorLeft === 0) {
      throw new Error('Erro interno do motor financeiro: devedores e credores desbalanceados')
    }
    const amountCents = Math.min(debtor.remaining, creditor.remaining)
    transfers.push({ from: debtor.id, to: creditor.id, amountCents })
    debtor.remaining -= amountCents
    creditor.remaining -= amountCents
  }
  return ok(transfers)
}

/**
 * "Quem deve para quem" por pessoa. Zera todos os saldos com no máximo n − 1 transferências
 * (n = pessoas com saldo ≠ 0), não necessariamente o mínimo absoluto; nunca valor 0 nem para si
 * mesmo. Exige ids únicos e soma dos saldos igual a zero.
 *
 * Um valor sugerido pode passar de MAX_CENTS (10^12), o limite por acerto no banco. O motor não
 * fatia (quebraria a garantia de n − 1): quem registra deve fatiar com `chunkSettlementAmount`.
 */
export function suggestSettlements(
  balances: readonly Pick<PersonBalance, 'userId' | 'balanceCents'>[],
): Result<Transfer[], BalanceError> {
  const result = greedyTransfers(
    balances.map((b) => ({ id: b.userId, balanceCents: b.balanceCents })),
  )
  if (!result.ok) return result
  return ok(
    result.value.map((t) => ({ fromUserId: t.from, toUserId: t.to, amountCents: t.amountCents })),
  )
}

/**
 * "Quem deve para quem" consolidado por núcleo: um casal paga/recebe como unidade e não há
 * transferências internas. Pessoas sem núcleo são unidades de uma pessoa.
 *
 * Como em `suggestSettlements`, um valor pode passar de MAX_CENTS; quem registra deve fatiar
 * com `chunkSettlementAmount` (blocos ≤ MAX_CENTS).
 */
export function suggestHouseholdSettlements(
  balances: readonly PersonBalance[],
  households: HouseholdMap,
): Result<HouseholdTransfer[], BalanceError> {
  const units = householdBalances(balances, households)
  if (!units.ok) return units
  const byKey = new Map(units.value.map((u) => [u.key, u]))
  const result = greedyTransfers(
    units.value.map((u) => ({ id: u.key, balanceCents: u.balanceCents })),
  )
  if (!result.ok) return result
  const transfers: HouseholdTransfer[] = []
  for (const t of result.value) {
    const from = must(byKey.get(t.from), 'unidade devedora sem registro')
    const to = must(byKey.get(t.to), 'unidade credora sem registro')
    transfers.push({
      from: { key: from.key, householdId: from.householdId, memberIds: from.memberIds },
      to: { key: to.key, householdId: to.householdId, memberIds: to.memberIds },
      amountCents: t.amountCents,
    })
  }
  return ok(transfers)
}
