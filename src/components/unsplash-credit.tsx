import { UNSPLASH_HOME_URL } from '@/lib/unsplash-attribution'
import { cn } from '@/lib/utils'

type UnsplashCreditProps = {
  /** Nome do fotógrafo. */
  name: string
  /** Perfil do fotógrafo no Unsplash (já com UTM). */
  url: string
  /**
   * `overlay`: sobre a foto, com fundo escuro para manter o contraste AA.
   * `plain`: sobre superfície clara.
   */
  tone?: 'overlay' | 'plain'
  /** Texto menor, para cards. */
  compact?: boolean
  /** `false`: só texto, sem links (cards, onde o card inteiro já é um link). */
  links?: boolean
  className?: string
}

const linkClass =
  'underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current'

/** Crédito exigido pelo Unsplash: "Foto de <fotógrafo> no Unsplash", com links para os dois. */
export function UnsplashCredit({
  name,
  url,
  tone = 'plain',
  compact = false,
  links = true,
  className,
}: UnsplashCreditProps) {
  return (
    <p
      className={cn(
        'leading-snug',
        compact ? 'text-[0.6875rem]' : 'text-xs',
        tone === 'overlay'
          ? 'rounded-xl bg-scrim/80 px-3 py-1.5 text-scrim-foreground backdrop-blur-sm'
          : 'text-muted-foreground',
        className,
      )}
    >
      {links ? (
        <>
          Foto de{' '}
          <a href={url} target="_blank" rel="noopener noreferrer" className={linkClass}>
            {name}
            <span className="sr-only"> (abre em nova aba)</span>
          </a>{' '}
          no{' '}
          <a
            href={UNSPLASH_HOME_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            Unsplash
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
        </>
      ) : (
        `Foto de ${name} no Unsplash`
      )}
    </p>
  )
}
