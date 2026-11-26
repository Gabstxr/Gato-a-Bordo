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
  className?: string
}

/**
 * Moldura de foto estilo álbum: papel (`bg-frame`), sombra leve e, no destaque, rotação de ±1–2°
 * e um pedaço de fita (`bg-tape`). Os enfeites são decorativos (`aria-hidden`) e estáticos.
 */
export function PhotoFrame({
  children,
  featured = false,
  tilt = 'left',
  className,
}: PhotoFrameProps) {
  return (
    <figure
      className={cn(
        'relative m-0',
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
      <div className="shadow-paper rounded-xs bg-frame p-2.5">{children}</div>
    </figure>
  )
}
