import { useCallback, useMemo } from 'react'

import {
  computeBalancesFromStored,
  householdBalances,
  pendingSettlements,
  suggestHouseholdSettlements,
  suggestSettlements,
  type FinanceError,
  type HouseholdBalance,
  type HouseholdMap,
  type HouseholdTransfer,
  type PersonBalance,
  type Transfer,
} from '@/features/finance'
import type { MemberRole } from '@/features/members/roles'
import { useAsyncResource, type AsyncResource, type LoadContext } from '@/hooks/use-async-resource'
import { reportError } from '@/lib/report-error'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import type { TripbookClient } from '@/lib/supabase'

import { fetchFinanceSnapshot, type FinanceSnapshot, type SettlementView } from './finance-api'

/** Dados derivados do snapshot pelo motor puro. */
export interface FinanceDerived {
  /** Um saldo por membro (positivo = a receber), ordenado por id. */
  balances: PersonBalance[]
  /** Saldo por núcleo; pessoas sem núcleo são unidades de uma pessoa. */
  householdBalances: HouseholdBalance[]
  /** "Quem deve para quem" por pessoa (no máximo n−1 transferências). */
  suggestions: Transfer[]
  /** "Quem deve para quem" por núcleo, sem transferências internas. */
  householdSuggestions: HouseholdTransfer[]
  /** Pessoa -> núcleo, só de quem tem núcleo (o formato que o motor espera). */
  householdMap: HouseholdMap
  /** Pagamentos aguardando a confirmação do recebedor; não contam nos saldos acima. */
  pendingSettlements: SettlementView[]
  /** Papel do usuário na viagem; `null` se ele não aparece na lista de membros. */
  myRole: MemberRole | null
  /** owner ou editor. */
  canEditExpenses: boolean
  /** Soma das despesas, em centavos. */
  totalSpentCents: number
  /** "Seu custo na viagem": soma das partes devidas do usuário (independe de quem pagou). */
  myCostCents: number
}

/** Falha do motor (dados incoerentes) ou exceção inesperada dele. */
export type EngineError = FinanceError | { readonly type: 'engine_exception' }

export type UseTripFinanceResult = AsyncResource<FinanceSnapshot> & {
  /** Preenchido só quando `status === 'ready'` e o motor calculou sem erro. */
  derived: FinanceDerived | null
  /** Não-nulo quando os dados chegaram mas o motor recusou calcular: a tela mostra erro. */
  engineError: EngineError | null
}

type Computed = { ok: true; derived: FinanceDerived } | { ok: false; error: EngineError }

function compute(snapshot: FinanceSnapshot, userId: string): Computed {
  const householdMap: HouseholdMap = new Map(
    snapshot.members.flatMap((member) =>
      member.householdId === null ? [] : [[member.userId, member.householdId] as const],
    ),
  )
  try {
    const balances = computeBalancesFromStored({
      expenses: snapshot.expenses,
      settlements: snapshot.settlements,
      members: snapshot.members.map((member) => member.userId),
      households: householdMap,
      knownHouseholdIds: new Set(snapshot.households.map((household) => household.id)),
    })
    if (!balances.ok) return { ok: false, error: balances.error }
    const units = householdBalances(balances.value, householdMap)
    if (!units.ok) return { ok: false, error: units.error }
    const suggestions = suggestSettlements(balances.value)
    if (!suggestions.ok) return { ok: false, error: suggestions.error }
    const householdSuggestions = suggestHouseholdSettlements(balances.value, householdMap)
    if (!householdSuggestions.ok) return { ok: false, error: householdSuggestions.error }

    const myRole = snapshot.members.find((member) => member.userId === userId)?.role ?? null
    return {
      ok: true,
      derived: {
        balances: balances.value,
        householdBalances: units.value,
        suggestions: suggestions.value,
        householdSuggestions: householdSuggestions.value,
        householdMap,
        pendingSettlements: pendingSettlements(snapshot.settlements),
        myRole,
        canEditExpenses: myRole === 'owner' || myRole === 'editor',
        totalSpentCents: snapshot.expenses.reduce((sum, expense) => sum + expense.amountCents, 0),
        myCostCents: snapshot.expenses.reduce(
          (sum, expense) =>
            sum +
            expense.shares.reduce(
              (inner, share) => (share.userId === userId ? inner + share.amountCents : inner),
              0,
            ),
          0,
        ),
      },
    }
  } catch (error) {
    reportError(error, 'finance:engine')
    return { ok: false, error: { type: 'engine_exception' } }
  }
}

/**
 * Erros do motor que podem vir de um snapshot lido em 4 requisições paralelas (não é uma
 * transação): alguém saiu ou uma despesa mudou entre as leituras. Uma nova busca costuma resolver.
 */
const TRANSIENT_ENGINE_ERRORS: ReadonlySet<string> = new Set([
  'not_member',
  'payer_not_member',
  'payer_not_in_household',
  'unknown_household',
  'settlement_not_member',
  'amount_mismatch',
])

function isTransient(computed: Computed | null): boolean {
  return computed !== null && !computed.ok && TRANSIENT_ENGINE_ERRORS.has(computed.error.type)
}

/**
 * Dados financeiros da viagem (snapshot) mais os saldos e sugestões calculados pelo motor.
 * Os cálculos são memoizados por snapshot; `retry` refaz a busca. Se o motor recusar o snapshot
 * por um erro de pertencimento ou de soma, a busca é refeita UMA vez dentro do próprio
 * carregamento (sem laço, sem piscar erro) antes de o erro chegar à tela.
 */
export function useTripFinance(
  client: TripbookClient,
  userId: string,
  tripId: string,
): UseTripFinanceResult {
  const load = useCallback(
    async ({ silent }: LoadContext) => {
      // Em segundo plano, dados que o motor recusa não trocam a tela (nem um formulário aberto)
      // por um erro: a recarga falha em silêncio e o snapshot anterior continua.
      const refuse = () => new Error('Dados financeiros incoerentes numa recarga em segundo plano')
      const first = await fetchFinanceSnapshot(client, tripId)
      const firstResult = compute(first, userId)
      if (firstResult.ok) return first
      if (!isTransient(firstResult)) {
        if (silent) throw refuse()
        return first
      }
      const second = await fetchFinanceSnapshot(client, tripId)
      if (silent && !compute(second, userId).ok) throw refuse()
      return second
    },
    [client, tripId, userId],
  )
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.finance)
  const resource = useAsyncResource(`finance:${userId}:${tripId}`, load, {
    errorContext: 'finance:load',
    subscribe,
  })
  const data = resource.data
  const computed = useMemo(() => (data ? compute(data, userId) : null), [data, userId])

  return {
    ...resource,
    derived: computed?.ok ? computed.derived : null,
    engineError: computed && !computed.ok ? computed.error : null,
  }
}
