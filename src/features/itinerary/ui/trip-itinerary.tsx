import { ArrowDownUp, ChevronDown, Plus, Route } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import {
  deleteItineraryItem,
  reorderItineraryDay,
  type ItineraryFailure,
  type ItinerarySnapshot,
} from '@/features/itinerary/data/itinerary-api'
import {
  formatDayHeading,
  groupItinerary,
  moveItemIds,
  type DayGroup,
  type MoveDirection,
} from '@/features/itinerary/data/itinerary-days'
import { itineraryErrorMessage } from '@/features/itinerary/data/itinerary-errors'
import { hasTimeConflict, orderByTime } from '@/features/itinerary/data/itinerary-time'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import { useTripItinerary } from '@/features/itinerary/data/use-trip-itinerary'
import type { PlaceView } from '@/features/places/data/place-mapper'
import { useConfirmAction } from '@/hooks/use-confirm-action'
import { toDateOnly } from '@/lib/dates'
import type { TripbookClient } from '@/lib/supabase'
import { cn } from '@/lib/utils'

import { ItineraryItemCard } from './itinerary-item-card'
import { moveButtonId } from './move-button-id'
import { useOpenDays } from './use-open-days'

type TripItineraryProps = {
  tripId: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
}

/** Aba Roteiro de uma viagem real: um bloco por dia, com reordenação e ações. */
export function TripItinerary({ tripId, startDate, endDate }: TripItineraryProps) {
  const auth = useAuth()
  if (auth.status !== 'signed-in') return <BackendNotConfigured headingLevel="h3" />
  return (
    <TripItineraryContent
      client={auth.client}
      userId={auth.user.id}
      tripId={tripId}
      startDate={startDate}
      endDate={endDate}
    />
  )
}

type ContentProps = TripItineraryProps & { client: TripbookClient; userId: string }

function describeFailure(failure: ItineraryFailure): string {
  return itineraryErrorMessage(failure.reason, failure.code)
}

/** Reordenação do dia em andamento (`snapshot` = a lista de antes, até a recarga chegar). */
interface MovingState {
  day: string
  snapshot: ItinerarySnapshot | null
}

type ItemHandlers = {
  canEdit: boolean
  placesById: ReadonlyMap<string, PlaceView>
  /** Há uma reordenação em andamento: todos os botões de mover ficam inertes. */
  moveBlocked: boolean
  onMove: (group: DayGroup, item: ItineraryItemView, direction: MoveDirection) => void
  onSortByTime: (group: DayGroup) => void
  onDelete: (item: ItineraryItemView) => void
  onCopy: (item: ItineraryItemView) => void
}

function DayItems({ group, handlers }: { group: DayGroup; handlers: ItemHandlers }) {
  return (
    <ul className="mt-2">
      {group.items.map((item, index) => (
        <ItineraryItemCard
          key={item.id}
          item={item}
          place={item.placeId === null ? undefined : handlers.placesById.get(item.placeId)}
          canEdit={handlers.canEdit}
          isFirst={index === 0}
          isLast={index === group.items.length - 1}
          moveBlocked={handlers.moveBlocked}
          onMove={(entry, direction) => {
            handlers.onMove(group, entry, direction)
          }}
          onDelete={handlers.onDelete}
          onCopy={handlers.onCopy}
        />
      ))}
    </ul>
  )
}

function daySummary(count: number): string {
  if (count === 0) return 'Nada planejado'
  return count === 1 ? '1 item' : `${String(count)} itens`
}

type DaySectionProps = {
  group: DayGroup
  handlers: ItemHandlers
  open: boolean
  onToggle: () => void
}

/** Um dia da viagem. O título é o botão que abre e fecha; fechado, só o resumo aparece. */
function DaySection({ group, handlers, open, onToggle }: DaySectionProps) {
  const headingId = `dia-titulo-${group.day}`
  const summaryId = `dia-resumo-${group.day}`
  const bodyId = `dia-corpo-${group.day}`
  return (
    <section id={`dia-${group.day}`} aria-labelledby={headingId} className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h3 id={headingId} className="min-w-0 font-serif text-2xl leading-snug">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            aria-describedby={summaryId}
            onClick={onToggle}
            className="-ml-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-accent/70"
          >
            {formatDayHeading(group.day, group.number)}
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-5 shrink-0 text-muted-foreground transition-transform',
                open && 'rotate-180',
              )}
            />
          </button>
        </h3>
        <p id={summaryId} className="font-mono text-xs text-muted-foreground">
          {daySummary(group.items.length)}
        </p>
      </div>
      <div id={bodyId} hidden={!open}>
        {handlers.canEdit && hasTimeConflict(group.items) ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1 min-h-11 text-muted-foreground"
            aria-disabled={handlers.moveBlocked}
            onClick={() => {
              if (!handlers.moveBlocked) handlers.onSortByTime(group)
            }}
          >
            <ArrowDownUp aria-hidden="true" />
            Ordenar por horário
            <span className="sr-only">: {formatDayHeading(group.day, group.number)}</span>
          </Button>
        ) : null}
        {group.items.length === 0 ? (
          handlers.canEdit ? (
            <Button asChild variant="link" className="min-h-11 text-sm">
              <Link to={`novo?dia=${group.day}`}>
                Adicionar neste dia
                <span className="sr-only">: {formatDayHeading(group.day, group.number)}</span>
              </Link>
            </Button>
          ) : null
        ) : (
          <DayItems group={group} handlers={handlers} />
        )}
      </div>
    </section>
  )
}

type DayListProps = {
  tripId: string
  days: readonly DayGroup[]
  handlers: ItemHandlers
  /** Dia da âncora `#dia-…` (volta do formulário): começa aberto. */
  revealDay: string | null
}

/** Os dias da viagem, recolhíveis. A escolha de dias abertos é lembrada por viagem na sessão. */
function DayList({ tripId, days, handlers, revealDay }: DayListProps) {
  const [today] = useState(() => toDateOnly(new Date()))
  const openDays = useOpenDays(tripId, days, today, revealDay)
  return (
    <>
      {days.map((group) => (
        <DaySection
          key={group.day}
          group={group}
          handlers={handlers}
          open={openDays.isOpen(group.day)}
          onToggle={() => {
            openDays.toggle(group.day)
          }}
        />
      ))}
    </>
  )
}

function TripItineraryContent({ client, userId, tripId, startDate, endDate }: ContentProps) {
  const itinerary = useTripItinerary(client, userId, tripId)
  const location = useLocation()
  const [moving, setMoving] = useState<MovingState | null>(null)
  const inFlight = useRef(false)
  const latestData = useRef<ItinerarySnapshot | undefined>(undefined)
  const focusMove = useRef<{ id: string; direction: MoveDirection } | null>(null)
  const focusList = useRef(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [announcement, setAnnouncement] = useState('')
  const announceFrame = useRef<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const emptyRef = useRef<HTMLDivElement>(null)
  const { retry } = itinerary
  const { hash } = location

  // Ajuste durante a renderização (não em efeito): a reordenação termina quando a recarga chega
  // (dados novos) ou falha (erro); o bloqueio não sobra pendente.
  if (
    moving !== null &&
    (itinerary.status === 'error' ||
      (itinerary.status === 'ready' &&
        moving.snapshot !== null &&
        moving.snapshot !== itinerary.data))
  ) {
    setMoving(null)
  }

  useEffect(() => {
    latestData.current = itinerary.data
    if (itinerary.status === 'error') {
      // A recarga depois de mover falhou: não deixa foco nem estado de "movendo" pendentes.
      focusMove.current = null
      return
    }
    if (itinerary.status !== 'ready') return
    // Depois de mover, o foco volta ao botão equivalente do mesmo item (já no lugar novo).
    const request = focusMove.current
    if (request) {
      focusMove.current = null
      document.getElementById(moveButtonId(request.id, request.direction))?.focus()
    }
    // Depois de apagar, o botão que tinha o foco some: o foco vai para a lista (ou o vazio).
    if (focusList.current) {
      focusList.current = false
      ;(emptyRef.current ?? listRef.current)?.focus()
    }
  }, [itinerary.data, itinerary.status])

  useEffect(
    () => () => {
      if (announceFrame.current !== null) cancelAnimationFrame(announceFrame.current)
    },
    [],
  )

  // Volta do formulário para a âncora do dia (`#dia-YYYY-MM-DD`): o bloco só existe depois da carga.
  useEffect(() => {
    if (itinerary.status !== 'ready' || hash === '') return
    const target = document.getElementById(hash.slice(1))
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView()
  }, [itinerary.status, hash])

  const remove = useConfirmAction<ItineraryItemView, ItineraryFailure>(async (item) => {
    const result = await deleteItineraryItem(client, tripId, item.id)
    if (result.ok) {
      setAnnouncement(`${item.title} foi apagado do roteiro.`)
      focusList.current = true
      retry()
    }
    return result
  }, describeFailure)

  function move(group: DayGroup, item: ItineraryItemView, direction: MoveDirection) {
    const ids = moveItemIds(
      group.items.map((entry) => entry.id),
      item.id,
      direction,
    )
    if (!ids) return Promise.resolve()
    const position = ids.indexOf(item.id) + 1
    return applyOrder(
      group,
      ids,
      `${item.title} movido para ${direction === 'up' ? 'cima' : 'baixo'}: posição ${String(position)} de ${String(ids.length)}.`,
      { id: item.id, direction },
    )
  }

  function sortByTime(group: DayGroup) {
    return applyOrder(group, orderByTime(group.items), 'Itens do dia ordenados por horário.', null)
  }

  async function applyOrder(
    group: DayGroup,
    ids: readonly string[],
    announcementText: string,
    focus: { id: string; direction: MoveDirection } | null,
  ) {
    if (inFlight.current) return
    inFlight.current = true
    focusMove.current = null
    setActionError(null)
    setMoving({ day: group.day, snapshot: null })
    try {
      const result = await reorderItineraryDay(client, tripId, group.day, ids)
      if (result.ok) {
        setAnnouncement(announcementText)
        focusMove.current = focus
        const snapshot = latestData.current
        setMoving(snapshot ? { day: group.day, snapshot } : null)
        retry()
      } else {
        setMoving(null)
        setActionError(describeFailure(result))
        // O dia mudou por baixo: recarrega para mostrar a ordem atual.
        if (result.code === 'reorder_mismatch') retry()
      }
    } finally {
      inFlight.current = false
    }
  }

  /** Limpa e reaplica o texto no frame seguinte: o mesmo anúncio repetido é lido de novo. */
  function announceAgain(text: string) {
    if (announceFrame.current !== null) cancelAnimationFrame(announceFrame.current)
    setAnnouncement('')
    announceFrame.current = requestAnimationFrame(() => {
      announceFrame.current = null
      setAnnouncement(text)
    })
  }

  async function copyCode(item: ItineraryItemView) {
    if (item.bookingRef === null) return
    setActionError(null)
    try {
      await navigator.clipboard.writeText(item.bookingRef)
      announceAgain(`Código da reserva de ${item.title} copiado.`)
    } catch {
      setActionError('Não foi possível copiar o código. Selecione o texto e copie manualmente.')
    }
  }

  if (itinerary.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Carregando o roteiro…</span>
        <Skeleton className="h-11 w-2/3" />
        <Skeleton className="mt-8 h-8 w-1/3" />
        <Skeleton className="mt-4 h-20 w-full" />
        <Skeleton className="mt-3 h-20 w-full" />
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

  const { canEdit } = itinerary
  const { items, places } = itinerary.data

  // A região de status é a mesma com a lista cheia ou vazia: apagar o último item também é
  // anunciado.
  const status = (
    <p role="status" className="sr-only">
      {announcement}
    </p>
  )

  if (items.length === 0) {
    return (
      <div className="space-y-8">
        {status}
        <div ref={emptyRef} tabIndex={-1} className="outline-none">
          <EmptyState
            icon={Route}
            illustration="gato-mochila-mapa"
            headingLevel="h3"
            title="O roteiro ainda está em branco"
            description={
              canEdit ? (
                <p>
                  Organize o dia a dia: atividades, refeições, transportes e reservas, com horário e
                  lugar.
                </p>
              ) : (
                <p>
                  Quando o dono ou um editor montar o roteiro, ele aparece aqui. Seu papel é de
                  leitor: você acompanha os planos, mas não adiciona itens.
                </p>
              )
            }
            action={
              canEdit ? (
                <Button asChild>
                  <Link to="novo">
                    <Plus aria-hidden="true" />
                    Adicionar ao roteiro
                  </Link>
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    )
  }

  const { days, outside } = groupItinerary(items, startDate, endDate)
  // Todos os dias ficam inertes enquanto uma reordenação está em andamento ou a recarga não chegou.
  const moveBlocked =
    moving !== null && (moving.snapshot === null || moving.snapshot === itinerary.data)
  const handlers: ItemHandlers = {
    canEdit,
    placesById: new Map(places.map((place) => [place.id, place])),
    moveBlocked,
    onMove: (group, item, direction) => void move(group, item, direction),
    onSortByTime: (group) => void sortByTime(group),
    onDelete: remove.open,
    onCopy: (item) => void copyCode(item),
  }

  return (
    <div className="space-y-5">
      {status}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {items.length === 1 ? '1 item' : `${String(items.length)} itens`}
        </p>
        {canEdit ? (
          <Button asChild>
            <Link to="novo">
              <Plus aria-hidden="true" />
              Adicionar ao roteiro
            </Link>
          </Button>
        ) : null}
      </div>

      {actionError ? <FormAlert>{actionError}</FormAlert> : null}

      <div ref={listRef} tabIndex={-1} className="space-y-5 outline-none">
        <DayList
          tripId={tripId}
          days={days}
          handlers={handlers}
          revealDay={hash.startsWith('#dia-') ? hash.slice(5) : null}
        />

        {outside.length > 0 ? (
          <section
            aria-labelledby="roteiro-fora-titulo"
            className="border-t border-foreground/15 pt-5"
          >
            <h3 id="roteiro-fora-titulo" className="font-serif text-2xl leading-snug font-normal">
              Fora das datas da viagem
            </h3>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
              As datas da viagem mudaram e estes itens ficaram de fora. Edite cada um para escolher
              um dia válido, ou apague o que não vale mais.
            </p>
            <div className="mt-4 space-y-5">
              {outside.map((group) => (
                <div key={group.day} id={`dia-${group.day}`} className="scroll-mt-24">
                  <p className="eyebrow">{formatDayHeading(group.day, null)}</p>
                  <DayItems group={group} handlers={handlers} />
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {remove.target ? (
        <ConfirmDialog
          title="Apagar este item?"
          description={<p>&ldquo;{remove.target.title}&rdquo; sai do roteiro da viagem.</p>}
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
