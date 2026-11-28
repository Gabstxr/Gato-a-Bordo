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

/** Um lado de um pagamento, para montar a frase. */
export type PaymentParty = {
  name: string
  /** Inclui o usuário atual: vira o sujeito da frase. */
  me: boolean
  /** Mais de uma pessoa sem nome próprio ("Ana e Beto"): verbo no plural. */
  many: boolean
}

export function personParty(
  members: readonly MemberView[],
  userId: string,
  meId: string,
): PaymentParty {
  return { name: personName(members, userId, meId), me: userId === meId, many: false }
}

export function unitParty(
  unit: { householdId: string | null; memberIds: readonly string[] },
  members: readonly MemberView[],
  households: readonly HouseholdView[],
  meId: string,
): PaymentParty {
  const household = households.find((item) => item.id === unit.householdId)
  return {
    name: unitName(unit, members, households, meId),
    me: unit.memberIds.includes(meId),
    many: unit.memberIds.length > 1 && !household?.customName,
  }
}

const PAID = { pay: ['pagou', 'pagaram'], receive: ['recebeu', 'receberam'] } as const

/** "Você" no meio da frase fica minúsculo ("para você"). */
function objectName(party: PaymentParty): string {
  return party.name === 'Você' ? 'você' : party.name
}

/**
 * Frase de pagamento em ordem direta. `owe` (dívida em aberto): quem deve é o sujeito,
 * "Ana deve R$ 50 para você". `done` (pagamento feito): o usuário é o sujeito quando participa,
 * "Você pagou R$ 50 para Ana", "Você recebeu R$ 50 de Ana", "Ana pagou R$ 50 para Beto".
 * Devolve o começo e o fim; o valor vai no meio (a tela o destaca).
 */
export function paymentSentence(
  from: PaymentParty,
  to: PaymentParty,
  tense: 'owe' | 'done',
): { lead: string; tail: string } {
  if (tense === 'owe') {
    return { lead: `${from.name} ${from.many ? 'devem' : 'deve'}`, tail: `para ${objectName(to)}` }
  }
  if (to.me && !from.me) {
    return { lead: `${to.name} ${PAID.receive[to.many ? 1 : 0]}`, tail: `de ${objectName(from)}` }
  }
  return { lead: `${from.name} ${PAID.pay[from.many ? 1 : 0]}`, tail: `para ${objectName(to)}` }
}

/** A frase inteira, para rótulos acessíveis. */
export function paymentText(
  from: PaymentParty,
  to: PaymentParty,
  amount: string,
  tense: 'owe' | 'done',
): string {
  const { lead, tail } = paymentSentence(from, to, tense)
  return `${lead} ${amount} ${tail}`
}
