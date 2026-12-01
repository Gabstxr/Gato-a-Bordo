import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import type { ChartExpense } from '@/features/finance/charts'
import { useTripFinance, type UseTripFinanceResult } from '@/features/finance/data/use-trip-finance'
import type { ItinerarySnapshot } from '@/features/itinerary/data/itinerary-api'
import {
  useTripItinerary,
  type UseTripItineraryResult,
} from '@/features/itinerary/data/use-trip-itinerary'
import type { PlaceView } from '@/features/places/data/place-mapper'
import type { TripbookClient } from '@/lib/supabase'

import type { Trip } from '../types'
import { ItineraryOverview } from './itinerary-overview'
import { mapLoadable, ready, type Loadable } from './loadable'
import { pickOverviewTip, summarizeItinerary } from './overview-data'
import { OverviewStats, type StatsFinance } from './overview-stats'
import { OverviewTipBanner } from './overview-tip-banner'
import { PlacesOverview } from './places-overview'
import { SettlementsOverview, type SettlementsData } from './settlements-overview'
import { SpendingOverview } from './spending-overview'

type TripDashboardProps = {
  trip: Trip
  isExample: boolean
  /** owner ou editor. */
  canEdit: boolean
  /** `YYYY-MM-DD`, no fuso local. */
  today: string
}

/** O que o painel mostra do snapshot financeiro. */
interface DashboardFinance extends StatsFinance, SettlementsData {
  expenses: readonly ChartExpense[]
}

/**
 * Painel da Visão geral: números, roteiro, gastos, lugares, acertos e uma dica. Lê o Financeiro e o
 * Roteiro (que traz os lugares) com os hooks das abas; a viagem de exemplo não busca nada.
 */
export function TripDashboard({ trip, isExample, canEdit, today }: TripDashboardProps) {
  const auth = useAuth()
  if (isExample) {
    return (
      <DashboardView
        trip={trip}
        canEdit={false}
        withTip={false}
        today={today}
        meId=""
        finance={ready(EMPTY_FINANCE)}
        itinerary={ready(EMPTY_ITINERARY)}
      />
    )
  }
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <LiveDashboard
      client={auth.client}
      userId={auth.user.id}
      trip={trip}
      canEdit={canEdit}
      today={today}
    />
  )
}

const EMPTY_FINANCE: DashboardFinance = {
  memberCount: 0,
  totalSpentCents: 0,
  expenses: [],
  members: [],
  debts: [],
  pending: [],
}

const EMPTY_ITINERARY: ItinerarySnapshot = { items: [], places: [], myRole: null }

type LiveDashboardProps = {
  client: TripbookClient
  userId: string
  trip: Trip
  canEdit: boolean
  today: string
}

function LiveDashboard({ client, userId, trip, canEdit, today }: LiveDashboardProps) {
  const finance = useTripFinance(client, userId, trip.id)
  const itinerary = useTripItinerary(client, userId, trip.id)

  return (
    <DashboardView
      trip={trip}
      canEdit={canEdit}
      withTip
      today={today}
      meId={userId}
      finance={financeLoadable(finance)}
      itinerary={itineraryLoadable(itinerary)}
    />
  )
}

function financeLoadable(finance: UseTripFinanceResult): Loadable<DashboardFinance> {
  if (finance.status === 'loading') return { status: 'loading' }
  if (finance.status === 'error') {
    return { status: 'error', retry: finance.retry, error: finance.error }
  }
  // Dados que o motor recusou: erro com nova tentativa, como no Financeiro.
  if (finance.derived === null) return { status: 'error', retry: finance.retry }
  const { members, expenses } = finance.data
  const { derived } = finance
  return ready({
    memberCount: members.length,
    totalSpentCents: derived.totalSpentCents,
    expenses,
    members,
    debts: derived.suggestions,
    pending: derived.pendingSettlements,
  })
}

function itineraryLoadable(itinerary: UseTripItineraryResult): Loadable<ItinerarySnapshot> {
  if (itinerary.status === 'loading') return { status: 'loading' }
  if (itinerary.status === 'error') {
    return { status: 'error', retry: itinerary.retry, error: itinerary.error }
  }
  return ready(itinerary.data)
}

type DashboardViewProps = {
  trip: Trip
  canEdit: boolean
  /** A viagem de exemplo não tem dica (não há o que planejar nela). */
  withTip: boolean
  today: string
  meId: string
  finance: Loadable<DashboardFinance>
  itinerary: Loadable<ItinerarySnapshot>
}

function DashboardView({
  trip,
  canEdit,
  withTip,
  today,
  meId,
  finance,
  itinerary,
}: DashboardViewProps) {
  const itineraryOverview = mapLoadable(itinerary, (data) =>
    summarizeItinerary(data.items, trip.startDate, trip.endDate, today),
  )
  const places = mapLoadable(itinerary, (data): readonly PlaceView[] => data.places)

  const tip = pickOverviewTip({
    today,
    meId,
    canEdit,
    budgetCents: trip.budgetCents,
    days: settled(itineraryOverview, (data) => data.allDays),
    pending: settled(finance, (data) => data.pending),
    totalSpentCents: settled(finance, (data) => data.totalSpentCents),
  })

  return (
    <div className="stagger space-y-6">
      <OverviewStats
        trip={trip}
        canEdit={canEdit}
        finance={finance}
        places={mapLoadable(places, (list) => ({
          total: list.length,
          visited: list.filter((place) => place.visitedAt !== null).length,
        }))}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <ItineraryOverview state={itineraryOverview} />
        <SpendingOverview
          state={mapLoadable(finance, (data) => data.expenses)}
          meId={meId}
          currency={trip.currency}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <PlacesOverview state={places} />
        <SettlementsOverview state={finance} meId={meId} currency={trip.currency} />
      </div>

      {withTip && tip ? <OverviewTipBanner tip={tip} /> : null}
    </div>
  )
}

/** Entrada da dica: `undefined` carregando, `null` com erro, o dado quando pronto. */
function settled<T, U>(state: Loadable<T>, select: (data: T) => U): U | null | undefined {
  if (state.status === 'loading') return undefined
  if (state.status === 'error') return null
  return select(state.data)
}
