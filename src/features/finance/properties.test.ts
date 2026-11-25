import { describe, expect, it } from 'vitest'
import { computeBalancesFromStored } from './balances'
import { compareIds, MAX_CENTS, MAX_SHARES, MAX_SPLITS } from './cents'
import { householdBalances } from './households'
import {
  chunkSettlementAmount,
  suggestHouseholdSettlements,
  suggestSettlements,
} from './settlements'
import { buildExpenseSplitsPayload, splitExpense } from './split'
import {
  computeBalancesByResplit,
  createRng,
  generateScenario,
  shuffleScenario,
  toStoredExpenses,
  unwrap,
  type Scenario,
} from './test-helpers'
import type { Settlement } from './types'

const SCENARIOS = 500

function run(s: Scenario) {
  const balances = unwrap(
    computeBalancesByResplit({
      expenses: s.expenses,
      settlements: s.settlements,
      members: s.members,
      households: s.households,
    }),
  )
  return {
    balances,
    people: unwrap(suggestSettlements(balances)),
    units: unwrap(householdBalances(balances, s.households)),
    consolidated: unwrap(suggestHouseholdSettlements(balances, s.households)),
  }
}

describe(`invariantes em ${SCENARIOS} cenários pseudoaleatórios (semente fixa)`, () => {
  it('cada despesa: partes somam o total, não negativas, ordenadas por id', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      for (const expense of s.expenses) {
        const parts = unwrap(
          splitExpense(expense, { members: s.members, households: s.households }),
        )
        const sum = parts.reduce((acc, p) => acc + BigInt(p.amountCents), 0n)
        expect(sum, `seed ${seed} ${expense.id}`).toBe(BigInt(expense.amountCents))
        expect(parts.every((p) => Number.isSafeInteger(p.amountCents) && p.amountCents >= 0)).toBe(
          true,
        )
        const ids = parts.map((p) => p.userId)
        expect(ids).toEqual([...ids].sort(compareIds))
      }
    }
  })

  it('equal: partes diferem no máximo 1 centavo; by_share: cada parte a menos de 1 centavo do exato', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      const ctx = { members: s.members, households: s.households }
      for (const expense of s.expenses) {
        const parts = unwrap(splitExpense(expense, ctx))
        if (expense.splitMode === 'equal') {
          const values = parts.map((p) => p.amountCents)
          expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1)
        }
        if (expense.splitMode === 'by_share') {
          const weights = new Map<string, number>()
          for (const p of expense.participants) {
            const ids =
              p.kind === 'person'
                ? [p.userId]
                : s.members.filter((m) => s.households.get(m) === p.householdId)
            for (const id of ids) weights.set(id, p.shares)
          }
          const totalWeight = [...weights.values()].reduce((a, b) => a + BigInt(b), 0n)
          for (const part of parts) {
            const exact = BigInt(expense.amountCents) * BigInt(weights.get(part.userId) ?? 0)
            const scaled = BigInt(part.amountCents) * totalWeight
            const diff = scaled > exact ? scaled - exact : exact - scaled
            expect(diff < totalWeight, `seed ${seed} ${expense.id}`).toBe(true)
            expect(part.shares, `seed ${seed} ${expense.id}`).toBe(weights.get(part.userId))
          }
        }
      }
    }
  })

  it('soma dos saldos = 0, por pessoa e por núcleo', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const { balances, units } = run(generateScenario(createRng(seed)))
      expect(
        balances.reduce((acc, b) => acc + BigInt(b.balanceCents), 0n),
        `seed ${seed}`,
      ).toBe(0n)
      expect(units.reduce((acc, u) => acc + BigInt(u.balanceCents), 0n)).toBe(0n)
    }
  })

  it('aplicar as transferências sugeridas zera todos os saldos (pessoa e núcleo)', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const { balances, people, units, consolidated } = run(generateScenario(createRng(seed)))

      const personState = new Map(balances.map((b) => [b.userId, b.balanceCents]))
      for (const t of people) {
        personState.set(t.fromUserId, (personState.get(t.fromUserId) ?? 0) + t.amountCents)
        personState.set(t.toUserId, (personState.get(t.toUserId) ?? 0) - t.amountCents)
      }
      expect(
        [...personState.values()].every((v) => v === 0),
        `seed ${seed}`,
      ).toBe(true)

      const unitState = new Map(units.map((u) => [u.key, u.balanceCents]))
      for (const t of consolidated) {
        unitState.set(t.from.key, (unitState.get(t.from.key) ?? 0) + t.amountCents)
        unitState.set(t.to.key, (unitState.get(t.to.key) ?? 0) - t.amountCents)
      }
      expect(
        [...unitState.values()].every((v) => v === 0),
        `seed ${seed}`,
      ).toBe(true)
    }
  })

  it('nenhuma transferência ≤ 0 ou para si; contagem ≤ saldos ≠ 0 menos 1', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const { balances, people, units, consolidated } = run(generateScenario(createRng(seed)))

      for (const t of people) {
        expect(t.amountCents).toBeGreaterThan(0)
        expect(Number.isSafeInteger(t.amountCents)).toBe(true)
        expect(t.fromUserId).not.toBe(t.toUserId)
      }
      const personNonZero = balances.filter((b) => b.balanceCents !== 0).length
      expect(people.length, `seed ${seed}`).toBeLessThanOrEqual(Math.max(personNonZero - 1, 0))

      for (const t of consolidated) {
        expect(t.amountCents).toBeGreaterThan(0)
        expect(t.from.key).not.toBe(t.to.key)
        expect(t.from.memberIds.some((id) => t.to.memberIds.includes(id))).toBe(false)
      }
      const unitNonZero = units.filter((u) => u.balanceCents !== 0).length
      expect(consolidated.length, `seed ${seed}`).toBeLessThanOrEqual(Math.max(unitNonZero - 1, 0))
    }
  })

  it('espelha o servidor: payload com ≤ 100 partes ≥ 0, soma = total, shares só em by_share', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      const ctx = { members: s.members, households: s.households }
      for (const expense of s.expenses) {
        const payload = unwrap(buildExpenseSplitsPayload(expense, ctx))
        const where = `seed ${seed} ${expense.id}`
        expect(payload.length, where).toBeGreaterThanOrEqual(1)
        expect(payload.length, where).toBeLessThanOrEqual(MAX_SPLITS)
        expect(new Set(payload.map((p) => p.user_id)).size, where).toBe(payload.length)
        for (const item of payload) {
          expect(Number.isInteger(item.amount_cents), where).toBe(true)
          expect(item.amount_cents, where).toBeGreaterThanOrEqual(0)
          expect(item.amount_cents, where).toBeLessThanOrEqual(MAX_CENTS)
          if (expense.splitMode === 'by_share') {
            expect(Number.isInteger(item.shares), where).toBe(true)
            expect(item.shares, where).toBeGreaterThanOrEqual(1)
            expect(item.shares, where).toBeLessThanOrEqual(MAX_SHARES)
          } else {
            expect('shares' in item, where).toBe(false)
          }
        }
        const amounts = payload.map((p) => p.amount_cents)
        expect(
          amounts.reduce((a, b) => a + BigInt(b), 0n),
          where,
        ).toBe(BigInt(expense.amountCents))
        if (expense.splitMode === 'equal') {
          expect(Math.max(...amounts) - Math.min(...amounts), where).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('ida e volta: aplicar as sugestões como acertos e recalcular zera todos os saldos', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      const stored = unwrap(
        toStoredExpenses(s.expenses, { members: s.members, households: s.households }),
      )
      const before = unwrap(
        computeBalancesFromStored({
          expenses: stored,
          settlements: s.settlements,
          members: s.members,
          households: s.households,
        }),
      )
      const suggested: Settlement[] = []
      for (const t of unwrap(suggestSettlements(before))) {
        // O banco limita cada acerto a 10^12: uma sugestão maior vira vários acertos.
        for (const amountCents of chunkSettlementAmount(t.amountCents)) {
          suggested.push({ ...t, id: `sug${suggested.length}`, amountCents })
        }
      }
      const after = unwrap(
        computeBalancesFromStored({
          expenses: stored,
          settlements: [...s.settlements, ...suggested],
          members: s.members,
          households: s.households,
        }),
      )
      expect(
        after.map((b) => b.balanceCents),
        `seed ${seed}`,
      ).toEqual(after.map(() => 0))
      // Prende o sinal: quem pagou o acerto sobe até zero, quem recebeu desce até zero.
      for (const t of suggested) {
        const debtor = before.find((b) => b.userId === t.fromUserId)
        const creditor = before.find((b) => b.userId === t.toUserId)
        expect(debtor?.balanceCents, `seed ${seed}`).toBeLessThan(0)
        expect(creditor?.balanceCents, `seed ${seed}`).toBeGreaterThan(0)
      }
    }
  })

  it('conta conjunta: o pago do núcleo soma o total e só os membros do núcleo recebem pago', () => {
    let joints = 0
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      const stored = unwrap(
        toStoredExpenses(s.expenses, { members: s.members, households: s.households }),
      )
      const balances = unwrap(
        computeBalancesFromStored({
          expenses: stored,
          settlements: [],
          members: s.members,
          households: s.households,
        }),
      )
      const paidTotal = balances.reduce((acc, b) => acc + BigInt(b.paidCents), 0n)
      expect(paidTotal, `seed ${seed}`).toBe(
        stored.reduce((acc, e) => acc + BigInt(e.amountCents), 0n),
      )
      for (const e of stored) {
        if (e.paidByHouseholdId === null) continue
        joints++
        expect(s.households.get(e.paidBy)).toBe(e.paidByHouseholdId)
      }
    }
    expect(joints).toBeGreaterThan(50)
  })

  it('determinismo: a mesma entrada embaralhada produz a mesma saída', () => {
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const scenario = generateScenario(createRng(seed))
      const expected = run(scenario)
      const rng = createRng(seed + 10_000)
      for (let round = 0; round < 3; round++) {
        expect(run(shuffleScenario(rng, scenario)), `seed ${seed}`).toEqual(expected)
      }
    }
  })

  it('o gerador exercita de fato os três modos, núcleos, acertos e os casos de borda', () => {
    const modes = new Set<string>()
    const seen = {
      households: 0,
      settlements: 0,
      singleMember: 0,
      ghostHouseholdIds: 0,
      smallTotals: 0,
      zeroParts: 0,
      bigShares: 0,
      expenses: 0,
    }
    for (let seed = 1; seed <= SCENARIOS; seed++) {
      const s = generateScenario(createRng(seed))
      for (const e of s.expenses) {
        modes.add(e.splitMode)
        seen.expenses++
        if (e.amountCents <= 5) seen.smallTotals++
        if (e.splitMode === 'by_amount' && e.participants.some((p) => p.amountCents === 0)) {
          seen.zeroParts++
        }
        if (e.splitMode === 'by_share' && e.participants.some((p) => p.shares > 5)) {
          seen.bigShares++
        }
      }
      if (s.households.size > 0) seen.households++
      if (s.settlements.length > 0) seen.settlements++
      if (s.members.length === 1) seen.singleMember++
      if ([...s.households.keys()].some((id) => !s.members.includes(id))) seen.ghostHouseholdIds++
    }
    expect([...modes].sort()).toEqual(['by_amount', 'by_share', 'equal'])
    expect(seen.households).toBeGreaterThan(SCENARIOS / 2)
    expect(seen.settlements).toBeGreaterThan(SCENARIOS / 2)
    expect(seen.singleMember).toBeGreaterThan(10)
    expect(seen.ghostHouseholdIds).toBeGreaterThan(SCENARIOS / 4)
    expect(seen.smallTotals / seen.expenses).toBeGreaterThan(0.08)
    expect(seen.zeroParts).toBeGreaterThan(10)
    expect(seen.bigShares).toBeGreaterThan(10)
  })
})
