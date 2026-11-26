import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type PhotoFrameProps = {
  children: ReactNode
  /**
   * Destaque: gira a foto um pouco e cola uma fita. Use só na foto principal da tela ou do dia;
   * as demais ficam retas, só com a moldura.
   */
  featured?: boolean
  /** Lado da inclinação do destaque. */
  tilt?: 'left' | 'right'
  /** Legenda de polaroid, em DM Serif Display itálico. Só texto que a tela já considera legenda. */
  caption?: ReactNode
  className?: string
}

/**
 * Polaroid: papel (`bg-frame`), sombra leve e, no destaque, rotação de ±1–2° e um pedaço de fita
 * terracota (`bg-tape`, o `terracotta-deco` translúcido). Os enfeites são decorativos
 * (`aria-hidden`) e estáticos. Com `caption`, a margem de baixo cresce como numa polaroid.
 */
export function PhotoFrame({
  children,
  featured = false,
  tilt = 'left',
  caption,
  className,
}: PhotoFrameProps) {
  return (
    <figure
      className={cn(
        'shadow-paper relative m-0 rounded-xs bg-frame p-2.5',
        caption && 'pb-0',
        featured && (tilt === 'left' ? '-rotate-[1.5deg]' : 'rotate-[1.2deg]'),
        className,
      )}
    >
      {featured ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute -top-3 z-10 h-6 w-20 bg-tape',
            tilt === 'left' ? 'left-1/2 -ml-10 -rotate-4' : 'left-5 -rotate-8',
          )}
        />
      ) : null}
      {children}
      {caption ? (
        <figcaption className="px-1 pt-2.5 pb-3.5 font-serif text-base text-muted-foreground italic">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  )
}
