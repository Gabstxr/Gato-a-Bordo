import { compareIds, isSafeBigInt } from './cents'
import { err, must, ok, type Result } from './result'
import type {
  BalanceError,
  HouseholdBalance,
  HouseholdId,
  HouseholdMap,
  HouseholdUnitRef,
  PersonBalance,
  UserId,
} from './types'

export function householdKey(householdId: HouseholdId): string {
  return `household:${householdId}`
}

export function personKey(userId: UserId): string {
  return `person:${userId}`
}

/** Membros (ordenados por id) que pertencem ao núcleo. Vazio se o núcleo não tem membros na viagem. */
export function membersOfHousehold(
  householdId: HouseholdId,
  members: readonly UserId[],
  households: HouseholdMap,
): UserId[] {
  return [...new Set(members)].filter((id) => households.get(id) === householdId).sort(compareIds)
}

/** Agrupa as pessoas em unidades (núcleos e pessoas sem núcleo), ordenadas por `key`. */
export function buildUnits(
  members: readonly UserId[],
  households: HouseholdMap,
): HouseholdUnitRef[] {
  const groups = new Map<string, { householdId: HouseholdId | null; memberIds: UserId[] }>()
  for (const userId of new Set(members)) {
    const householdId = households.get(userId) ?? null
    const key = householdId === null ? personKey(userId) : householdKey(householdId)
    const group = groups.get(key) ?? { householdId, memberIds: [] }
    group.memberIds.push(userId)
    groups.set(key, group)
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      householdId: group.householdId,
      memberIds: group.memberIds.sort(compareIds),
    }))
    .sort((a, b) => compareIds(a.key, b.key))
}

/** Saldo por núcleo = soma dos saldos dos membros. Pessoas sem núcleo formam unidades de uma pessoa. */
export function householdBalances(
  balances: readonly PersonBalance[],
  households: HouseholdMap,
): Result<HouseholdBalance[], BalanceError> {
  const byUser = new Map<string, number>()
  for (const b of balances) {
    if (byUser.has(b.userId)) return err({ type: 'duplicate_id', id: b.userId })
    if (!Number.isSafeInteger(b.balanceCents)) {
      return err({ type: 'invalid_balance', id: b.userId, value: b.balanceCents })
    }
    byUser.set(b.userId, b.balanceCents)
  }
  const units = buildUnits(
    balances.map((b) => b.userId),
    households,
  )
  const result: HouseholdBalance[] = []
  for (const unit of units) {
    let sum = 0n
    for (const id of unit.memberIds)
      sum += BigInt(must(byUser.get(id), 'saldo do membro da unidade'))
    if (!isSafeBigInt(sum)) {
      return err({
        type: 'balance_overflow',
        userId: must(unit.memberIds[0], 'unidade sem membros'),
      })
    }
    result.push({ ...unit, balanceCents: Number(sum) })
  }
  return ok(result)
}
