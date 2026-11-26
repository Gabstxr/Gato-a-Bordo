import { MapPin } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { createPlace, updatePlace } from '@/features/places/data/places-api'
import { placeErrorMessage } from '@/features/places/data/places-errors'
import { useTripPlaces } from '@/features/places/data/use-trip-places'
import { getPointsOfInterestService, type PointsOfInterestService } from '@/lib/google-places'
import type { TripbookClient } from '@/lib/supabase'

import { PlaceForm, type PlaceSubmitMeta, type PlaceSubmitResult } from './place-form'
import {
  emptyPlaceValues,
  toPlaceInput,
  valuesFromPlace,
  type PlaceFormValues,
} from './place-form-schema'

type PlaceScreenProps = {
  tripId: string
  isExample: boolean
  /** Destino da viagem: contexto da busca no Google. */
  destination?: string | undefined
  /** Sem `placeId`, cria; com ele, edita. */
  placeId?: string | undefined
  /** Serviço de busca. `undefined` = padrão (Google, ou `null` sem chave); testes injetam um mock. */
  points?: PointsOfInterestService | null
}

/** Estados de página (exemplo, sem backend, carregando, erro, permissão) e o formulário. */
export function PlaceScreen({ tripId, isExample, destination, placeId, points }: PlaceScreenProps) {
  const auth = useAuth()

  if (isExample) {
    return (
      <EmptyState
        icon={MapPin}
        headingLevel="h3"
        title="Aqui você salva os lugares"
        description={
          <p>
            Numa viagem sua, este formulário guarda restaurantes, museus, mirantes e outros
            endereços que o grupo quer conhecer. A pré-visualização não grava nada.
          </p>
        }
      />
    )
  }
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <PlaceScreenContent
      client={auth.client}
      userId={auth.user.id}
      tripId={tripId}
      placeId={placeId}
      destination={destination}
      points={points}
    />
  )
}

type ContentProps = {
  client: TripbookClient
  userId: string
  tripId: string
  placeId: string | undefined
  destination: string | undefined
  points: PointsOfInterestService | null | undefined
}

function PlaceScreenContent({
  client,
  userId,
  tripId,
  placeId,
  destination,
  points: pointsProp,
}: ContentProps) {
  const places = useTripPlaces(client, userId, tripId)
  const navigate = useNavigate()
  // `undefined` = padrão; `null` = sem busca. Resolvido uma vez por montagem.
  const [points] = useState<PointsOfInterestService | null>(() =>
    pointsProp === undefined ? getPointsOfInterestService() : pointsProp,
  )
  const backTo = `/viagens/${tripId}/lugares`

  if (places.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-4 h-12 w-full" />
        <Skeleton className="mt-4 h-32 w-full" />
      </div>
    )
  }
  if (places.status === 'error') {
    return (
      <ErrorState
        title="Não foi possível carregar os lugares"
        error={places.error}
        onRetry={places.retry}
      />
    )
  }

  if (!places.canEdit) {
    return (
      <EmptyState
        icon={MapPin}
        headingLevel="h3"
        title="Só dono e editores salvam lugares"
        description={
          <p>
            Seu papel nesta viagem é de leitor. Você pode ver a lista de lugares, mas quem adiciona
            ou altera é o dono ou um editor.
          </p>
        }
        action={<BackLink to={backTo} label="Voltar aos lugares" />}
      />
    )
  }

  const place =
    placeId === undefined ? undefined : places.data.places.find((item) => item.id === placeId)
  if (placeId !== undefined && !place) {
    return (
      <EmptyState
        icon={MapPin}
        headingLevel="h3"
        title="Lugar não encontrado"
        description={<p>Este lugar não existe mais ou foi apagado por outra pessoa.</p>}
        action={<BackLink to={backTo} label="Voltar aos lugares" />}
      />
    )
  }

  async function save(
    values: PlaceFormValues,
    { categoryChanged }: PlaceSubmitMeta,
  ): Promise<PlaceSubmitResult> {
    const input = toPlaceInput(values)
    const result = place
      ? await updatePlace(client, tripId, place.id, input, { categoryChanged })
      : await createPlace(client, tripId, input)
    if (!result.ok) return { ok: false, message: placeErrorMessage(result.reason, result.code) }
    void navigate(backTo, { replace: true })
    return { ok: true }
  }

  return (
    <PlaceForm
      initialValues={place ? valuesFromPlace(place) : emptyPlaceValues()}
      points={points}
      destination={destination}
      submitLabel={place ? 'Salvar alterações' : 'Adicionar lugar'}
      submittingLabel={place ? 'Salvando…' : 'Adicionando…'}
      cancelTo={backTo}
      onSubmit={save}
    />
  )
}
