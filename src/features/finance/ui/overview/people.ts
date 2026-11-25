import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'

/** Nome de uma pessoa; texto neutro para quem já saiu da viagem. */
export function memberName(members: readonly MemberView[], userId: string): string {
  return members.find((member) => member.userId === userId)?.displayName ?? 'Ex-participante'
}

/** Nome em frases: "Você" para o usuário atual. */
export function personName(members: readonly MemberView[], userId: string, meId: string): string {
  return userId === meId ? 'Você' : memberName(members, userId)
}

/** Nome de uma unidade de saldo: o núcleo, ou a pessoa quando ela não tem núcleo. */
export function unitName(
  unit: { householdId: string | null; memberIds: readonly string[] },
  members: readonly MemberView[],
  households: readonly HouseholdView[],
  meId: string,
): string {
  if (unit.householdId !== null) {
    const household = households.find((item) => item.id === unit.householdId)
    if (household) return household.name
  }
  return unit.memberIds.map((id) => personName(members, id, meId)).join(' e ')
}
