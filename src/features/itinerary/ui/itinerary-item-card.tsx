import {
  ArrowDown,
  ArrowUp,
  BedDouble,
  Bookmark,
  Bus,
  Compass,
  Copy,
  ExternalLink,
  MapPin,
  Pencil,
  Trash2,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatTimeLabel, type MoveDirection } from '@/features/itinerary/data/itinerary-days'
import {
  ITINERARY_KIND_LABELS,
  type ItineraryKind,
} from '@/features/itinerary/data/itinerary-kinds'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import type { PlaceView } from '@/features/places/data/place-mapper'
import { buildGoogleMapsUrl } from '@/lib/google-places'

import { moveButtonId } from './move-button-id'

/** Observações maiores que isto ficam recolhidas, com "Ver mais". */
const NOTES_PREVIEW_CHARS = 160

const KIND_ICONS: Record<ItineraryKind, LucideIcon> = {
  activity: Compass,
  meal: Utensils,
  transport: Bus,
  lodging: BedDouble,
  other: Bookmark,
}

type ItineraryItemCardProps = {
  item: ItineraryItemView
  /** Lugar salvo ligado ao item (já resolvido pela lista). */
  place: PlaceView | undefined
  canEdit: boolean
  isFirst: boolean
  isLast: boolean
  /** Reordenação do dia em andamento: os botões de mover ficam inertes. */
  moveBlocked: boolean
  onMove: (item: ItineraryItemView, direction: MoveDirection) => void
  onDelete: (item: ItineraryItemView) => void
  onCopy: (item: ItineraryItemView) => void
}

type MoveButtonProps = {
  item: ItineraryItemView
  direction: MoveDirection
  disabled: boolean
  blocked: boolean
  onMove: (item: ItineraryItemView, direction: MoveDirection) => void
}

function MoveButton({ item, direction, disabled, blocked, onMove }: MoveButtonProps) {
  const Icon = direction === 'up' ? ArrowUp : ArrowDown
  const inert = disabled || blocked
  return (
    <Button
      id={moveButtonId(item.id, direction)}
      type="button"
      variant="ghost"
      size="icon"
      aria-disabled={inert}
      className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
      onClick={() => {
        if (!inert) onMove(item, direction)
      }}
    >
      <Icon aria-hidden="true" />
      <span className="sr-only">
        {direction === 'up' ? 'Mover para cima' : 'Mover para baixo'}: {item.title}
      </span>
    </Button>
  )
}

/** Um item do dia: horário, título em serifa, tipo, local, reserva, observações e ações. */
export function ItineraryItemCard({
  item,
  place,
  canEdit,
  isFirst,
  isLast,
  moveBlocked,
  onMove,
  onDelete,
  onCopy,
}: ItineraryItemCardProps) {
  const notesId = useId()
  const [expanded, setExpanded] = useState(false)
  const time = formatTimeLabel(item.startsAt, item.endsAt)
  const KindIcon = KIND_ICONS[item.kind]
  const longNotes = item.notes !== null && item.notes.length > NOTES_PREVIEW_CHARS

  return (
    <li className="relative border-l border-border pb-8 pl-6 last:pb-2">
      <span
        aria-hidden="true"
        className="absolute top-1.5 -left-1.25 size-2.5 rounded-full border border-primary bg-background"
      />

      <p className="text-sm text-muted-foreground tabular-nums">
        {time.text}
        {time.nextDay ? (
          <span className="ml-2 rounded-sm bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
            +1 dia
          </span>
        ) : null}
      </p>

      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h4 className="font-serif text-xl leading-snug font-normal break-words">{item.title}</h4>
        <Badge variant="secondary">
          <KindIcon aria-hidden="true" className="size-3.5" />
          {ITINERARY_KIND_LABELS[item.kind]}
        </Badge>
      </div>

      {place ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-2">
          <p className="flex items-center gap-1.5 text-sm break-words text-muted-foreground">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            {place.name}
          </p>
          <Button asChild variant="ghost" size="sm" className="min-h-11">
            <a href={buildGoogleMapsUrl(place)} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Abrir no Maps
              <span className="sr-only">: {place.name} (abre em nova aba)</span>
            </a>
          </Button>
        </div>
      ) : item.locationText ? (
        <p className="mt-2 flex items-center gap-1.5 text-sm break-words text-muted-foreground">
          <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
          {item.locationText}
        </p>
      ) : null}

      {item.bookingRef ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-2">
          <p className="text-sm text-muted-foreground">
            Reserva <span className="font-mono text-foreground">{item.bookingRef}</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => {
              onCopy(item)
            }}
          >
            <Copy aria-hidden="true" />
            Copiar
            <span className="sr-only">: código da reserva de {item.title}</span>
          </Button>
        </div>
      ) : null}

      {item.notes ? (
        <div className="mt-3">
          <p
            id={notesId}
            className={`text-[0.9375rem] leading-relaxed break-words whitespace-pre-line ${
              longNotes && !expanded ? 'line-clamp-3' : ''
            }`}
          >
            {item.notes}
          </p>
          {longNotes ? (
            <Button
              type="button"
              variant="link"
              size="inline"
              className="mt-1 min-h-11 text-sm"
              aria-expanded={expanded}
              aria-controls={notesId}
              onClick={() => {
                setExpanded((value) => !value)
              }}
            >
              {expanded ? 'Ver menos' : 'Ver mais'}
              <span className="sr-only"> observações de {item.title}</span>
            </Button>
          ) : null}
        </div>
      ) : null}

      {canEdit ? (
        <div className="mt-2 -ml-2 flex flex-wrap items-center gap-x-1">
          <MoveButton
            item={item}
            direction="up"
            disabled={isFirst}
            blocked={moveBlocked}
            onMove={onMove}
          />
          <MoveButton
            item={item}
            direction="down"
            disabled={isLast}
            blocked={moveBlocked}
            onMove={onMove}
          />
          <Button asChild variant="ghost" size="icon">
            <Link to={item.id}>
              <Pencil aria-hidden="true" />
              <span className="sr-only">Editar {item.title}</span>
            </Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-destructive"
            onClick={() => {
              onDelete(item)
            }}
          >
            <Trash2 aria-hidden="true" />
            <span className="sr-only">Apagar {item.title}</span>
          </Button>
        </div>
      ) : null}
    </li>
  )
}
