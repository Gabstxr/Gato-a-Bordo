import { Check, ExternalLink, Pencil, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import type { PlaceView } from '@/features/places/data/place-mapper'
import { buildGoogleMapsUrl } from '@/lib/google-places'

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

/** Um lugar na lista: nome em serifa, categoria, endereço, observações e ações. */
export function PlaceCard({ place, canEdit, busy, onToggleVisited, onDelete }: PlaceCardProps) {
  const notesId = useId()
  const [expanded, setExpanded] = useState(false)
  const visited = place.visitedAt !== null
  const longNotes = place.notes !== null && place.notes.length > NOTES_PREVIEW_CHARS

  return (
    <li className="border-b border-border py-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h4 className="font-serif text-xl leading-snug font-normal break-words">{place.name}</h4>
        <Badge variant="secondary">{PLACE_CATEGORY_LABELS[place.category]}</Badge>
        {visited && !canEdit ? <Badge variant="outline">Visitado</Badge> : null}
      </div>

      {place.address ? (
        <p className="mt-1.5 text-sm leading-relaxed break-words text-muted-foreground">
          {place.address}
        </p>
      ) : null}

      {place.notes ? (
        <div className="mt-3">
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

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button asChild variant="ghost" className="-ml-3">
          <a href={buildGoogleMapsUrl(place)} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
            Abrir no Maps
            <span className="sr-only">: {place.name} (abre em nova aba)</span>
          </a>
        </Button>

        {canEdit ? (
          <>
            <Button
              type="button"
              variant={visited ? 'default' : 'outline'}
              aria-pressed={visited}
              aria-disabled={busy}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-60"
              onClick={() => {
                if (!busy) onToggleVisited(place)
              }}
            >
              {visited ? <Check aria-hidden="true" /> : null}
              {/* Rótulo fixo: quem muda é o `aria-pressed` (e o ícone, para quem enxerga). */}
              Visitado
              <span className="sr-only">: {place.name}</span>
            </Button>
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
