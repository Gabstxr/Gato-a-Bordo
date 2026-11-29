import { Route } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import {
  createItineraryItem,
  reorderItineraryDay,
  updateItineraryItem,
} from '@/features/itinerary/data/itinerary-api'
import { planDayOrder } from '@/features/itinerary/data/itinerary-reorder'
import { createPlace } from '@/features/places/data/places-api'
import { placeErrorMessage } from '@/features/places/data/places-errors'
import { toPlaceInput, type PlaceFormValues } from '@/features/places/ui/place-form-schema'
import { getPointsOfInterestService, type PointsOfInterestService } from '@/lib/google-places'
import { reportError } from '@/lib/report-error'
import {
  buildTripDays,
  formatDayNumeric,
  formatDayOption,
} from '@/features/itinerary/data/itinerary-days'
import { itineraryErrorMessage } from '@/features/itinerary/data/itinerary-errors'
import { useTripItinerary } from '@/features/itinerary/data/use-trip-itinerary'
import type { TripbookClient } from '@/lib/supabase'

import {
  ItineraryItemForm,
  type CreatePlaceResult,
  type DayOption,
  type ItinerarySubmitResult,
} from './itinerary-item-form'
import {
  customKindsOf,
  emptyItineraryValues,
  toItineraryInput,
  valuesFromItem,
  type ItineraryFormValues,
} from './itinerary-form-schema'

type ItineraryScreenProps = {
  tripId: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  isExample: boolean
  /** Destino da viagem: contexto da busca no Google ao criar um lugar. */
  destination?: string | undefined
  /** Sem `itemId`, cria; com ele, edita. */
  itemId?: string | undefined
  /** Serviço de busca. `undefined` = padrão (Google, ou `null` sem chave); testes injetam um mock. */
  points?: PointsOfInterestService | null
}

/** Estados de página (exemplo, sem backend, carregando, erro, permissão) e o formulário. */
export function ItineraryScreen({
  tripId,
  startDate,
  endDate,
  isExample,
  destination,
  itemId,
  points,
}: ItineraryScreenProps) {
  const auth = useAuth()

  if (isExample) {
    return (
      <EmptyState
        icon={Route}
        headingLevel="h3"
        title="Aqui você monta o roteiro"
        description={<p>Aqui você guarda o que vai fazer em cada dia.</p>}
      />
    )
  }
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <ItineraryScreenContent
      client={auth.client}
      userId={auth.user.id}
      tripId={tripId}
      startDate={startDate}
      endDate={endDate}
      itemId={itemId}
      destination={destination}
      points={points}
    />
  )
}

type ContentProps = {
  client: TripbookClient
  userId: string
  tripId: string
  startDate: string
  endDate: string
  itemId: string | undefined
  destination: string | undefined
  points: PointsOfInterestService | null | undefined
}

function ItineraryScreenContent({
  client,
  userId,
  tripId,
  startDate,
  endDate,
  itemId,
  destination,
  points: pointsProp,
}: ContentProps) {
  const itinerary = useTripItinerary(client, userId, tripId)
  // `undefined` = padrão; `null` = sem busca. Resolvido uma vez por montagem.
  const [points] = useState<PointsOfInterestService | null>(() =>
    pointsProp === undefined ? getPointsOfInterestService() : pointsProp,
  )
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const backTo = `/viagens/${tripId}/roteiro`

  if (itinerary.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-4 h-12 w-full" />
        <Skeleton className="mt-4 h-32 w-full" />
      </div>
    )
  }
  if (itinerary.status === 'error') {
    return (
      <ErrorState
        title="Não conseguimos carregar o roteiro"
        error={itinerary.error}
        onRetry={itinerary.retry}
      />
    )
  }

  if (!itinerary.canEdit) {
    return (
      <EmptyState
        icon={Route}
        headingLevel="h3"
        title="Só dono e editores montam o roteiro"
        description={<p>Você é leitor: vê o roteiro. Só o dono e os editores mudam.</p>}
        action={<BackLink to={backTo} label="Voltar ao roteiro" />}
      />
    )
  }

  const { items, places } = itinerary.data
  const item = itemId === undefined ? undefined : items.find((entry) => entry.id === itemId)
  if (itemId !== undefined && !item) {
    return (
      <EmptyState
        icon={Route}
        headingLevel="h3"
        title="Item não encontrado"
        description={<p>Este item não existe mais ou foi apagado por outra pessoa.</p>}
        action={<BackLink to={backTo} label="Voltar ao roteiro" />}
      />
    )
  }

  const tripDays = buildTripDays(startDate, endDate)
  const dayOptions: DayOption[] = tripDays.map((entry) => ({
    day: entry.day,
    label: formatDayOption(entry.day, entry.number),
  }))
  // Item de um dia que ficou fora das datas: o dia atual continua como opção, marcado.
  if (item && !tripDays.some((entry) => entry.day === item.day)) {
    dayOptions.push({ day: item.day, label: `${formatDayNumeric(item.day)} (fora das datas)` })
  }

  const requestedDay = searchParams.get('dia')
  const defaultDay =
    requestedDay !== null && tripDays.some((entry) => entry.day === requestedDay)
      ? requestedDay
      : (tripDays[0]?.day ?? '')

  async function save(values: ItineraryFormValues): Promise<ItinerarySubmitResult> {
    const input = toItineraryInput(values)
    let savedId: string
    if (item) {
      const result = await updateItineraryItem(client, tripId, item.id, input)
      if (!result.ok) {
        return { ok: false, message: itineraryErrorMessage(result.reason, result.code) }
      }
      savedId = item.id
    } else {
      const result = await createItineraryItem(client, tripId, input)
      if (!result.ok) {
        return { ok: false, message: itineraryErrorMessage(result.reason, result.code) }
      }
      savedId = result.id
    }

    // O item já está salvo: pôr o dia em ordem cronológica é um extra, e falhar aqui não é erro
    // do formulário.
    const plan = planDayOrder(items, { id: savedId, day: input.day, startsAt: input.startsAt })
    if (plan) {
      const reordered = await reorderItineraryDay(client, tripId, plan.day, plan.ids)
      if (!reordered.ok) reportError(new Error(reordered.code), 'itinerary:auto-order')
    }
    void navigate(`${backTo}#dia-${input.day}`, { replace: true })
    return { ok: true }
  }

  async function addPlace(values: PlaceFormValues): Promise<CreatePlaceResult> {
    const input = toPlaceInput(values)
    const result = await createPlace(client, tripId, input)
    if (!result.ok) return { ok: false, message: placeErrorMessage(result.reason, result.code) }
    return { ok: true, place: { id: result.id, name: input.name } }
  }

  return (
    <ItineraryItemForm
      initialValues={item ? valuesFromItem(item) : emptyItineraryValues(defaultDay)}
      dayOptions={dayOptions}
      places={places}
      customKinds={customKindsOf(items)}
      otherItems={items}
      itemId={item?.id ?? null}
      onCreatePlace={addPlace}
      points={points}
      destination={destination}
      submitLabel={item ? 'Salvar alterações' : 'Adicionar ao roteiro'}
      submittingLabel={item ? 'Salvando…' : 'Adicionando…'}
      cancelTo={backTo}
      onSubmit={save}
    />
  )
}
