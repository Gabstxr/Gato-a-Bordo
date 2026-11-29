import { Check, ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import type { PlaceView } from '@/features/places/data/place-mapper'
import { buildGoogleMapsUrl } from '@/lib/google-places'
import { cn } from '@/lib/utils'

/** Observações maiores que isto ficam recolhidas, com "Ver mais". */
const NOTES_PREVIEW_CHARS = 160

type PlaceCardProps = {
  place: PlaceView
  canEdit: boolean
  /** Alteração do "visitado" em andamento para este lugar. */
  busy: boolean
  onToggleVisited: (place: PlaceView) => void
  onDelete: (place: PlaceView) => void
}

/**
 * Um lugar na lista, em cartão: à esquerda o marcador de visitado (botão para quem edita), no
 * meio nome, categoria, endereço e observações, e as ações juntas à direita (embaixo no celular).
 */
export function PlaceCard({ place, canEdit, busy, onToggleVisited, onDelete }: PlaceCardProps) {
  const notesId = useId()
  const [expanded, setExpanded] = useState(false)
  const visited = place.visitedAt !== null
  const longNotes = place.notes !== null && place.notes.length > NOTES_PREVIEW_CHARS

  return (
    <li className="shadow-paper flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border border-border bg-card p-3 sm:flex-nowrap sm:p-4">
      {canEdit ? (
        <button
          type="button"
          aria-pressed={visited}
          aria-disabled={busy}
          onClick={() => {
            if (!busy) onToggleVisited(place)
          }}
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-disabled:pointer-events-none aria-disabled:opacity-60 motion-reduce:transition-none',
            visited
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-input text-transparent hover:border-primary hover:text-muted-foreground',
          )}
        >
          <Check aria-hidden="true" className="size-5" strokeWidth={2.5} />
          {/* Rótulo fixo: quem muda é o `aria-pressed` (e o visto, para quem enxerga). */}
          <span className="sr-only">Visitado: {place.name}</span>
        </button>
      ) : null}

      <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] pt-1.5 sm:basis-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h4
            className={cn(
              'font-serif text-xl leading-snug font-normal break-words',
              visited && 'text-muted-foreground',
            )}
          >
            {place.name}
          </h4>
          <Badge variant="secondary">{PLACE_CATEGORY_LABELS[place.category]}</Badge>
          {visited && !canEdit ? <Badge variant="outline">Visitado</Badge> : null}
        </div>

        {place.address ? (
          <p className="mt-1 text-sm leading-relaxed break-words text-muted-foreground">
            {place.address}
          </p>
        ) : null}

        {place.notes ? (
          <div className="mt-2">
            <p
              id={notesId}
              className={`text-[0.9375rem] leading-relaxed break-words whitespace-pre-line ${
                longNotes && !expanded ? 'line-clamp-3' : ''
              }`}
            >
              {place.notes}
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
                <span className="sr-only"> observações de {place.name}</span>
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="-mr-1 ml-auto flex shrink-0 items-center sm:-mt-0.5">
        <Button asChild variant="ghost" size="sm" className="min-h-11">
          <a href={buildGoogleMapsUrl(place)} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Abrir no Maps
            <span className="sr-only">: {place.name} (abre em nova aba)</span>
          </a>
        </Button>
        {canEdit ? (
          <>
            <Button asChild variant="ghost" size="icon">
              <Link to={place.id}>
                <Pencil aria-hidden="true" />
                <span className="sr-only">Editar {place.name}</span>
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-destructive"
              onClick={() => {
                onDelete(place)
              }}
            >
              <Trash2 aria-hidden="true" />
              <span className="sr-only">Apagar {place.name}</span>
            </Button>
          </>
        ) : null}
      </div>
    </li>
  )
}
