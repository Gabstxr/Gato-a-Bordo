import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type TicketCardProps = {
  /** Foto ou capa, na parte de cima do bilhete. */
  image: ReactNode
  /** Enfeite sobre a foto (ex.: `Stamp`), já posicionado por quem usa. */
  overlay?: ReactNode
  /** Canhoto: a lateral destacada pelo picote. Sem ele, o bilhete não tem picote. */
  stub?: ReactNode
  /** Corpo do bilhete. O link do card inteiro (`after:absolute after:inset-0`) fica aqui. */
  children: ReactNode
  className?: string
}

/**
 * Card estilo bilhete: capa em cima e corpo embaixo, separado do canhoto por um picote tracejado.
 * O card é a área clicável (o `Link` do corpo se estende com `after:inset-0`), por isso é
 * `relative`. Hover, foco e clique seguem o padrão dos cards clicáveis do app.
 */
export function TicketCard({ image, overlay, stub, children, className }: TicketCardProps) {
  return (
    <article
      className={cn(
        'group shadow-paper relative overflow-hidden rounded-2xl border border-border bg-card text-card-foreground transition-[border-color,translate] hover:border-input has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring motion-safe:active:translate-y-px',
        className,
      )}
    >
      <div className="relative">
        {image}
        {overlay}
      </div>
      <div className="flex items-stretch gap-4 p-4 sm:p-5">
        <div className="min-w-0 flex-1">{children}</div>
        {stub ? (
          <>
            <span aria-hidden="true" className="-my-4 border-l-2 border-dashed border-border" />
            <div className="flex shrink-0 flex-col items-center justify-center text-center">
              {stub}
            </div>
          </>
        ) : null}
      </div>
    </article>
  )
}
