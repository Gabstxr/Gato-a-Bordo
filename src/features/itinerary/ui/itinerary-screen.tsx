import { Route } from 'lucide-react'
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
  type DayOption,
  type ItinerarySubmitResult,
} from './itinerary-item-form'
import {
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
  /** Sem `itemId`, cria; com ele, edita. */
  itemId?: string | undefined
}

/** Estados de página (exemplo, sem backend, carregando, erro, permissão) e o formulário. */
export function ItineraryScreen({
  tripId,
  startDate,
  endDate,
  isExample,
  itemId,
}: ItineraryScreenProps) {
  const auth = useAuth()

  if (isExample) {
    return (
      <EmptyState
        icon={Route}
        headingLevel="h3"
        title="Aqui você monta o roteiro"
        description={
          <p>
            Numa viagem sua, este formulário guarda atividades, refeições, transportes e reservas de
            cada dia. A pré-visualização não grava nada.
          </p>
        }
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
}

function ItineraryScreenContent({
  client,
  userId,
  tripId,
  startDate,
  endDate,
  itemId,
}: ContentProps) {
  const itinerary = useTripItinerary(client, userId, tripId)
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
        title="Não foi possível carregar o roteiro"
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
        description={
          <p>
            Seu papel nesta viagem é de leitor. Você pode ver o roteiro, mas quem adiciona ou altera
            os itens é o dono ou um editor.
          </p>
        }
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

  return (
    <ItineraryItemForm
      initialValues={item ? valuesFromItem(item) : emptyItineraryValues(defaultDay)}
      dayOptions={dayOptions}
      places={places}
      newPlaceTo={`/viagens/${tripId}/lugares/novo`}
      submitLabel={item ? 'Salvar alterações' : 'Adicionar ao roteiro'}
      submittingLabel={item ? 'Salvando…' : 'Adicionando…'}
      cancelTo={backTo}
      onSubmit={save}
    />
  )
}
