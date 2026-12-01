import { useId, useState } from 'react'
import { Link } from 'react-router'

import { journalEntryLabel } from '@/features/journal/data/group-journal'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { formatInstant } from '@/lib/dates'
import { cn } from '@/lib/utils'

import { JournalCollage } from './journal-collage'

/** Acima disto o texto é cortado na folha, com "Continuar lendo" para abrir ali mesmo. */
const LONG_BODY_CHARS = 480

type JournalEntryCardProps = {
  entry: JournalEntryView
  authorName: string
  /** Fotos da colagem assinadas na lista. Ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
  /** Abre o carrossel das fotos desta memória na posição clicada. */
  onOpenPhotos: (index: number) => void
}

/**
 * Uma memória escrita na folha do dia: colagem de polaroides (à direita no `sm+`, em cima no
 * celular), título com marca-texto, o texto e a assinatura de quem escreveu. Texto longo vem
 * cortado em 8 linhas e "Continuar lendo" abre o resto na própria folha. O título leva à página da
 * memória; as fotos abrem o carrossel ali mesmo, sem sair do Diário.
 */
export function JournalEntryCard({
  entry,
  authorName,
  urls,
  onPhotoError,
  onOpenPhotos,
}: JournalEntryCardProps) {
  const label = journalEntryLabel(entry, authorName)
  const photoCount = entry.photoPaths.length
  const long = entry.body.length > LONG_BODY_CHARS || entry.body.split('\n').length > 8
  const [expanded, setExpanded] = useState(false)
  const bodyId = useId()

  return (
    <li>
      <article aria-label={`Memória ${label}`} className="flow-root">
        {photoCount > 0 ? (
          <div className="mb-5 w-full max-w-72 sm:float-right sm:mb-3 sm:ml-8 sm:w-56 lg:w-64">
            <JournalCollage
              paths={entry.photoPaths}
              urls={urls}
              onPhotoError={onPhotoError}
              onOpen={onOpenPhotos}
              entryLabel={label}
            />
          </div>
        ) : null}

        {/* Só o texto é pautado: as linhas começam no topo dele e seguem o `leading-7`, então
            assentam sob cada linha escrita. Vai até as bordas da folha, por cima da margem. */}
        <div className="paper-ruled -mr-5 -ml-12 pr-5 pl-12 sm:-mr-8 sm:-ml-20 sm:pr-8 sm:pl-20">
          <h4 className="font-serif text-2xl leading-7 font-normal break-words">
            <Link
              to={entry.id}
              className="relative rounded-sm bg-[linear-gradient(transparent_55%,var(--primary-soft)_55%)] box-decoration-clone px-0.5 after:absolute after:inset-x-0 after:-inset-y-2 after:content-[''] hover:bg-[linear-gradient(transparent_40%,var(--primary-soft)_40%)]"
            >
              {label}
            </Link>
          </h4>
          <p
            id={bodyId}
            className={cn(
              'text-[0.9375rem] leading-7 break-words whitespace-pre-line',
              long && !expanded && 'line-clamp-8',
            )}
          >
            {entry.body}
          </p>
          {long ? (
            // Uma linha da pauta (h-7); a área de toque passa de 44px pelo ::after.
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => {
                setExpanded((value) => !value)
              }}
              className="relative h-7 rounded-sm text-sm font-medium text-primary-ink underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-2 after:content-[''] hover:underline"
            >
              {expanded ? 'Mostrar menos' : 'Continuar lendo'}
              <span className="sr-only">: {label}</span>
            </button>
          ) : null}
          {/* Cada pedaço fica inteiro; a linha só quebra nos " · ". */}
          <p className="text-right font-mono text-xs leading-7 text-muted-foreground">
            <span className="font-serif text-lg whitespace-nowrap italic">
              <span aria-hidden="true">— </span>
              <span>{authorName}</span>
            </span>
            {' · '}
            <time dateTime={entry.createdAt} className="whitespace-nowrap">
              {formatInstant(entry.createdAt)}
            </time>
            {photoCount > 0 ? (
              <>
                {' · '}
                <span className="whitespace-nowrap">
                  {photoCount === 1 ? '1 foto' : `${String(photoCount)} fotos`}
                </span>
              </>
            ) : null}
          </p>
        </div>
      </article>
    </li>
  )
}
