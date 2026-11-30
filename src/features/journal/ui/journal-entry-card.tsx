import { Link } from 'react-router'

import { journalEntryLabel } from '@/features/journal/data/group-journal'
import type { JournalEntryView } from '@/features/journal/data/journal-mapper'
import { formatInstant } from '@/lib/dates'
import { cn } from '@/lib/utils'

import { JournalCollage } from './journal-collage'

/** Acima disto o texto é cortado na folha e mostra "Continuar lendo". */
const LONG_BODY_CHARS = 480

type JournalEntryCardProps = {
  entry: JournalEntryView
  authorName: string
  /** Fotos da colagem assinadas na lista. Ausente = carregando; `null` = indisponível. */
  urls: ReadonlyMap<string, string | null>
  onPhotoError: (path: string) => void
}

/**
 * Uma memória escrita na folha do dia: colagem de polaroides (à direita no `sm+`, em cima no
 * celular), título com marca-texto, o texto (cortado se for longo) e a assinatura de quem
 * escreveu. A memória inteira leva à página dela, com todas as fotos.
 */
export function JournalEntryCard({ entry, authorName, urls, onPhotoError }: JournalEntryCardProps) {
  const label = journalEntryLabel(entry, authorName)
  const photoCount = entry.photoPaths.length
  const long = entry.body.length > LONG_BODY_CHARS || entry.body.split('\n').length > 8

  return (
    <li>
      <article
        aria-label={`Memória ${label}`}
        className="group relative flow-root rounded-sm has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring"
      >
        {photoCount > 0 ? (
          <JournalCollage
            paths={entry.photoPaths}
            urls={urls}
            onPhotoError={onPhotoError}
            className="mb-5 w-full max-w-72 sm:float-right sm:mb-3 sm:ml-8 sm:w-56 lg:w-64"
          />
        ) : null}

        {/* Só o texto é pautado: as linhas começam no topo dele e seguem o `leading-7`, então
            assentam sob cada linha escrita. Vai até as bordas da folha, por cima da margem. */}
        <div className="paper-ruled -mr-5 -ml-12 pr-5 pl-12 sm:-mr-8 sm:-ml-20 sm:pr-8 sm:pl-20">
          <h4 className="font-serif text-2xl leading-7 font-normal break-words">
            <Link
              to={entry.id}
              className="bg-[linear-gradient(transparent_55%,var(--primary-soft)_55%)] box-decoration-clone px-0.5 outline-none group-hover:bg-[linear-gradient(transparent_40%,var(--primary-soft)_40%)] after:absolute after:inset-0 after:content-['']"
            >
              {label}
            </Link>
          </h4>
          <p
            className={cn(
              'text-[0.9375rem] leading-7 break-words whitespace-pre-line',
              long && 'line-clamp-8',
            )}
          >
            {entry.body}
          </p>
          {long ? (
            <p aria-hidden="true" className="text-sm leading-7 font-medium text-primary-ink">
              Continuar lendo →
            </p>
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
