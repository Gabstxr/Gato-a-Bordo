import { MapPin, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import {
  filterPlaces,
  groupPlacesByArea,
  type PlaceFilters,
} from '@/features/places/data/group-places'
import type { PlaceView } from '@/features/places/data/place-mapper'
import {
  deletePlace,
  setPlaceVisited,
  type PlaceFailure,
  type PlacesSnapshot,
} from '@/features/places/data/places-api'
import { placeErrorMessage } from '@/features/places/data/places-errors'
import { useTripPlaces } from '@/features/places/data/use-trip-places'
import { useConfirmAction } from '@/hooks/use-confirm-action'
import type { TripbookClient } from '@/lib/supabase'

import { PlaceCard } from './place-card'
import { PlaceFiltersBar } from './place-filters'

const DEFAULT_FILTERS: PlaceFilters = { category: 'all', visit: 'all' }

type TripPlacesProps = { tripId: string }

/** Aba Lugares de uma viagem real: lista agrupada por área, filtros e ações. */
export function TripPlaces({ tripId }: TripPlacesProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return <TripPlacesContent client={auth.client} userId={auth.user.id} tripId={tripId} />
}

type ContentProps = { client: TripbookClient; userId: string; tripId: string }

function describeFailure(failure: PlaceFailure): string {
  return placeErrorMessage(failure.reason, failure.code)
}

function TripPlacesContent({ client, userId, tripId }: ContentProps) {
  const places = useTripPlaces(client, userId, tripId)
  const [filters, setFilters] = useState<PlaceFilters>(DEFAULT_FILTERS)
  // Escrita em andamento por lugar.
  const [savingIds, setSavingIds] = useState<ReadonlySet<string>>(new Set())
  // Escrita concluída, esperando a recarga: o lugar fica ocupado enquanto a lista na tela for
  // a mesma de antes da escrita, então o botão não manda o mesmo PATCH de novo.
  const [reloadingIds, setReloadingIds] = useState<ReadonlyMap<string, PlacesSnapshot>>(new Map())
  const latestData = useRef<PlacesSnapshot | undefined>(undefined)
  const focusAfterReload = useRef(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const emptyRef = useRef<HTMLDivElement>(null)
  const { retry } = places

  useEffect(() => {
    latestData.current = places.data
    // Depois de apagar, o botão que tinha o foco some com a recarga: leva o foco para o que sobrou
    // (a lista ou, se foi o último lugar, o estado vazio).
    if (focusAfterReload.current && places.status === 'ready') {
      focusAfterReload.current = false
      ;(emptyRef.current ?? listRef.current)?.focus()
    }
  }, [places.data, places.status])

  const remove = useConfirmAction<PlaceView, PlaceFailure>(async (place) => {
    const result = await deletePlace(client, tripId, place.id)
    if (result.ok) {
      setAnnouncement(`${place.name} foi apagado da lista.`)
      focusAfterReload.current = true
      retry()
    }
    return result
  }, describeFailure)

  async function toggleVisited(place: PlaceView) {
    const visit = place.visitedAt === null
    setActionError(null)
    setSavingIds((current) => new Set(current).add(place.id))
    try {
      const result = await setPlaceVisited(client, tripId, place.id, visit)
      if (result.ok) {
        setAnnouncement(
          visit ? `${place.name} marcado como visitado.` : `${place.name} voltou para a visitar.`,
        )
        const snapshot = latestData.current
        if (snapshot) setReloadingIds((current) => new Map(current).set(place.id, snapshot))
        retry()
      } else {
        setActionError(describeFailure(result))
      }
    } finally {
      setSavingIds((current) => {
        const next = new Set(current)
        next.delete(place.id)
        return next
      })
    }
  }

  if (places.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando os lugares…</span>
        <Skeleton className="h-11 w-2/3" />
        <Skeleton className="mt-8 h-8 w-1/3" />
        <Skeleton className="mt-4 h-20 w-full" />
        <Skeleton className="mt-3 h-20 w-full" />
      </div>
    )
  }
  if (places.status === 'error') {
    return (
      <ErrorState
        title="Não conseguimos carregar os lugares"
        error={places.error}
        onRetry={places.retry}
      />
    )
  }

  const { canEdit } = places
  const all = places.data.places

  const visible = filterPlaces(all, filters)
  const groups = groupPlacesByArea(visible)
  const visitedCount = all.filter((place) => place.visitedAt !== null).length

  // A região de status é a mesma com a lista cheia ou vazia: apagar o último lugar também é
  // anunciado.
  const status = (
    <p role="status" className="sr-only">
      {announcement}
    </p>
  )

  if (all.length === 0) {
    return (
      <div className="space-y-8">
        {status}
        <div ref={emptyRef} tabIndex={-1} className="outline-none">
          <EmptyState
            icon={MapPin}
            headingLevel="h3"
            title="Nenhum lugar na lista ainda"
            description={
              canEdit ? (
                <p>Guarde os lugares que quer conhecer.</p>
              ) : (
                <p>Os lugares aparecem aqui quando o dono ou um editor salvar.</p>
              )
            }
            action={
              canEdit ? (
                <Button asChild>
                  <Link to="novo">
                    <Plus aria-hidden="true" />
                    Adicionar lugar
                  </Link>
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {status}

      <div className="shadow-paper rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-serif text-2xl leading-tight">
              {String(visitedCount)} de {String(all.length)}{' '}
              <span className="font-sans text-base text-muted-foreground">
                {all.length === 1 ? 'lugar visitado' : 'lugares visitados'}
              </span>
            </p>
            <div
              aria-hidden="true"
              className="mt-2 h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full origin-left animate-grow-x rounded-full bg-lagoon transition-[width] motion-reduce:transition-none"
                style={{ width: `${String(Math.round((visitedCount / all.length) * 100))}%` }}
              />
            </div>
          </div>
          {canEdit ? (
            <Button asChild>
              <Link to="novo">
                <Plus aria-hidden="true" />
                Adicionar lugar
              </Link>
            </Button>
          ) : null}
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <PlaceFiltersBar filters={filters} onChange={setFilters} />
        </div>
      </div>

      {actionError ? <FormAlert>{actionError}</FormAlert> : null}

      <div ref={listRef} tabIndex={-1} className="stagger space-y-10 outline-none">
        {groups.length === 0 ? (
          <div className="border-t border-foreground/15 pt-6">
            <p className="font-serif text-lg">Nenhum lugar com esses filtros.</p>
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() => {
                setFilters(DEFAULT_FILTERS)
              }}
            >
              Limpar filtros
            </Button>
          </div>
        ) : (
          groups.map((group, index) => (
            <section
              key={group.area ?? '__outros__'}
              aria-labelledby={`lugares-grupo-${String(index)}`}
            >
              <div className="flex items-baseline gap-3 border-b border-foreground/15 pb-2">
                <h3
                  id={`lugares-grupo-${String(index)}`}
                  className="font-serif text-2xl leading-tight font-normal"
                >
                  {group.label}
                </h3>
                <span className="font-mono text-xs text-muted-foreground">
                  {group.places.length === 1 ? '1 lugar' : `${String(group.places.length)} lugares`}
                </span>
              </div>
              <ul className="mt-4 space-y-3">
                {group.places.map((place) => (
                  <PlaceCard
                    key={place.id}
                    place={place}
                    canEdit={canEdit}
                    busy={savingIds.has(place.id) || reloadingIds.get(place.id) === places.data}
                    onToggleVisited={(item) => void toggleVisited(item)}
                    onDelete={remove.open}
                  />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {remove.target ? (
        <ConfirmDialog
          title="Apagar este lugar?"
          description={<p>&ldquo;{remove.target.name}&rdquo; sai da lista da viagem.</p>}
          confirmLabel="Sim, apagar"
          destructive
          pending={remove.pending}
          error={remove.error}
          returnFocusTo={() => listRef.current}
          onConfirm={() => void remove.confirm()}
          onClose={remove.close}
        />
      ) : null}
    </div>
  )
}
