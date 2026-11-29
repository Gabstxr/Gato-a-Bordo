import {
  AlertTriangle,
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

import { LuggageTag } from '@/components/luggage-tag'
import { Button } from '@/components/ui/button'
import type { MoveDirection } from '@/features/itinerary/data/itinerary-days'
import { describeTime } from '@/features/itinerary/data/itinerary-time'
import {
  ITINERARY_KIND_LABELS,
  type ItineraryKind,
} from '@/features/itinerary/data/itinerary-kinds'
import type { ItineraryItemView } from '@/features/itinerary/data/itinerary-mapper'
import type { PlaceView } from '@/features/places/data/place-mapper'
import { buildGoogleMapsUrl } from '@/lib/google-places'
import { cn } from '@/lib/utils'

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
  /** O horário se sobrepõe ao de outro item do mesmo dia. */
  conflict: boolean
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
  conflict,
  isFirst,
  isLast,
  moveBlocked,
  onMove,
  onDelete,
  onCopy,
}: ItineraryItemCardProps) {
  const notesId = useId()
  const [expanded, setExpanded] = useState(false)
  const time = describeTime(item.startsAt, item.endsAt)
  const spokenTime = time.duration ? `${time.spoken}, duração ${time.duration}` : time.spoken
  const KindIcon = KIND_ICONS[item.kind]
  const longNotes = item.notes !== null && item.notes.length > NOTES_PREVIEW_CHARS

  return (
    <li className="group/item grid grid-cols-[4.25rem_minmax(0,1fr)] sm:grid-cols-[4.5rem_minmax(0,1fr)]">
      {/* Coluna de horário: decorativa; o leitor de tela ouve o horário dentro do título (h4). */}
      <div className="pt-3 pr-3 text-right">
        <div aria-hidden="true">
          {time.start === null ? (
            <p className="font-mono text-base leading-6 text-muted-foreground">&mdash;</p>
          ) : (
            <>
              <p className="font-mono text-base leading-6 font-medium tabular-nums">{time.start}</p>
              {time.until ? (
                <p className="font-mono text-xs leading-4 text-muted-foreground tabular-nums">
                  {time.until}
                </p>
              ) : null}
              {time.nextDay ? (
                <p className="mt-0.5 inline-block rounded-sm bg-secondary px-1 font-mono text-xs leading-4 text-secondary-foreground">
                  +1 dia
                </p>
              ) : null}
              {time.duration ? (
                <p className="font-mono text-xs leading-4 text-muted-foreground tabular-nums">
                  {time.duration}
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>

      <div className="relative min-w-0 border-l-2 border-dotted border-lagoon/50 pb-3 pl-4 group-last/item:pb-1">
        <span
          aria-hidden="true"
          className="absolute top-4 -left-1.5 size-2.5 rounded-full bg-lagoon ring-2 ring-background"
        />

        <div
          className={cn(
            'shadow-paper rounded-xl border bg-card px-3.5 py-2.5',
            time.start === null && 'border-dashed border-input',
          )}
        >
          <div className="flex flex-wrap items-start justify-between gap-x-2">
            <div className="flex min-w-40 flex-1 items-start gap-2">
              <h4 className="font-serif text-xl leading-snug font-normal break-words">
                {item.title}
                <span className="sr-only">, {spokenTime}</span>
              </h4>
              <KindIcon
                aria-hidden="true"
                className="mt-1.5 size-4 shrink-0 text-muted-foreground"
              />
              {item.kindLabel !== null ? (
                // Tipo criado pelo grupo: o ícone de "Outro" não diz o nome, então ele aparece.
                <span className="mt-1.5 font-mono text-xs leading-4 text-muted-foreground">
                  {item.kindLabel}
                </span>
              ) : (
                <span className="sr-only">{ITINERARY_KIND_LABELS[item.kind]}</span>
              )}
            </div>

            {canEdit ? (
              <div className="-mt-2 -mr-2.5 ml-auto flex items-center">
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
          </div>

          {conflict ? (
            <p className="flex items-center gap-1.5 text-sm text-secondary-foreground">
              <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0 text-terracotta" />
              Horário bate com outro item deste dia
            </p>
          ) : null}

          {place || item.locationText || item.bookingRef ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0 text-sm text-muted-foreground">
              {place ? (
                <>
                  <p className="flex items-center gap-1.5 break-words">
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
                </>
              ) : item.locationText ? (
                <p className="flex items-center gap-1.5 break-words">
                  <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                  {item.locationText}
                </p>
              ) : null}
              {item.bookingRef ? (
                <>
                  <p className="flex items-center gap-2">
                    Reserva <LuggageTag>{item.bookingRef}</LuggageTag>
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
                </>
              ) : null}
            </div>
          ) : null}

          {item.notes ? (
            <div className="mt-1.5">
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
                  className="min-h-11 text-sm"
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
        </div>
      </div>
    </li>
  )
}
