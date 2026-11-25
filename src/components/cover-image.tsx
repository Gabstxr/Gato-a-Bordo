import type { CSSProperties } from 'react'

import { UnsplashCredit } from '@/components/unsplash-credit'
import { cn } from '@/lib/utils'

export type CoverRatio = '21/9' | '16/9' | '3/2' | '4/3' | '4/5' | '1/1' | 'none'
export type CoverTone = 'forest' | 'earth' | 'sand'

type CoverImageProps = {
  /** URL da fotografia. Sem ela, renderiza o placeholder editorial. */
  src?: string
  /** Texto alternativo. Use `''` quando a imagem for decorativa. */
  alt: string
  /** Proporção. Use `none` quando a altura vier de `className`. */
  ratio?: CoverRatio
  /** Paleta do placeholder. */
  tone?: CoverTone
  /** Legenda do placeholder. `null` esconde a legenda. */
  placeholderLabel?: string | null
  /** Crédito da foto (Unsplash). Exibido sobre a imagem, só quando há `src`. */
  credit?: { name: string; url: string }
  /** Canto do crédito. Em cards, `bottom-left`; no topo da viagem, `top-right`. */
  creditPosition?: 'bottom-left' | 'top-right'
  /** Carrega a imagem imediatamente (capas acima da dobra). */
  priority?: boolean
  className?: string
}

const RATIO_CLASS: Record<CoverRatio, string> = {
  '21/9': 'aspect-[21/9]',
  '16/9': 'aspect-video',
  '3/2': 'aspect-[3/2]',
  '4/3': 'aspect-[4/3]',
  '4/5': 'aspect-[4/5]',
  '1/1': 'aspect-square',
  none: '',
}

const TONE_BACKGROUND: Record<CoverTone, string> = {
  forest: [
    'radial-gradient(120% 90% at 85% 5%, color-mix(in oklab, var(--clay) 60%, transparent), transparent 60%)',
    'linear-gradient(165deg, var(--primary-soft) 0%, color-mix(in oklab, var(--primary) 30%, var(--primary-soft)) 100%)',
  ].join(', '),
  earth: [
    'radial-gradient(110% 90% at 20% 0%, color-mix(in oklab, var(--primary-soft) 70%, transparent), transparent 55%)',
    'linear-gradient(170deg, var(--terracotta-soft) 0%, var(--clay) 100%)',
  ].join(', '),
  sand: [
    'radial-gradient(100% 80% at 80% 10%, color-mix(in oklab, var(--terracotta-soft) 80%, transparent), transparent 60%)',
    'linear-gradient(170deg, var(--muted) 0%, var(--secondary) 100%)',
  ].join(', '),
}

/** Textura de papel: ruído em tons de preto com alfa, sem cores fixas. */
const GRAIN_STYLE: CSSProperties = {
  backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>",
  )}")`,
}

/**
 * Capa fotográfica. Ponto único onde fotos reais entram: sem `src`, mostra um
 * placeholder editorial (gradiente terroso/verde, textura de papel e paisagem em linhas).
 */
export function CoverImage({
  src,
  alt,
  ratio = '16/9',
  tone = 'forest',
  placeholderLabel = 'Sem foto de capa',
  priority = false,
  credit,
  creditPosition = 'bottom-left',
  className,
}: CoverImageProps) {
  const rootClass = cn('relative overflow-hidden bg-muted', RATIO_CLASS[ratio], className)

  if (src) {
    return (
      <div className={rootClass}>
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
        {credit ? (
          <div
            className={cn(
              'absolute z-10',
              creditPosition === 'top-right'
                ? 'max-w-[calc(100%-9rem)]'
                : 'max-w-[calc(100%-1.5rem)]',
              creditPosition === 'top-right' ? 'top-4 right-4' : 'bottom-3 left-3',
            )}
          >
            <UnsplashCredit
              name={credit.name}
              url={credit.url}
              tone="overlay"
              compact={creditPosition === 'bottom-left'}
              // Em cards, o card inteiro já é um link: o crédito vira texto e os links ficam na capa grande.
              links={creditPosition !== 'bottom-left'}
            />
          </div>
        ) : null}
      </div>
    )
  }

  const isDecorative = alt === ''

  return (
    <div
      className={rootClass}
      role={isDecorative ? undefined : 'img'}
      aria-label={isDecorative ? undefined : alt}
      aria-hidden={isDecorative ? true : undefined}
      style={{ backgroundImage: TONE_BACKGROUND[tone] }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 300"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 size-full"
      >
        <circle cx="292" cy="96" r="34" fill="currentColor" className="text-terracotta/20" />
        <g fill="none" stroke="currentColor" strokeWidth="0.8" className="text-primary/20">
          <path d="M-10 62 C 70 44, 150 84, 230 64 S 360 40, 410 58" />
          <path d="M-10 84 C 80 66, 150 104, 236 86 S 356 62, 410 80" />
          <path d="M-10 106 C 76 90, 160 124, 240 108 S 352 86, 410 102" />
        </g>
        <path
          d="M0 214 L58 176 L104 198 L168 140 L226 186 L284 158 L344 192 L400 170 V300 H0 Z"
          fill="currentColor"
          className="text-primary/15"
        />
        <path
          d="M0 252 C 70 222, 124 238, 182 218 C 242 198, 300 234, 400 208 V300 H0 Z"
          fill="currentColor"
          className="text-primary/25"
        />
        <path
          d="M0 282 C 90 262, 170 276, 250 262 C 310 252, 360 264, 400 256 V300 H0 Z"
          fill="currentColor"
          className="text-primary/35"
        />
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-25 mix-blend-multiply"
        style={GRAIN_STYLE}
      />
      {placeholderLabel ? (
        <span
          aria-hidden="true"
          className="absolute top-3 right-3 rounded-full bg-card/80 px-2.5 py-1 text-[0.6875rem] font-medium tracking-wide text-secondary-foreground backdrop-blur-sm"
        >
          {placeholderLabel}
        </span>
      ) : null}
    </div>
  )
}
