import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type PageHeaderProps = {
  title: string
  eyebrow?: string
  description?: ReactNode
  actions?: ReactNode
  className?: string
}

/** Cabeçalho editorial de página (h1). */
export function PageHeader({ title, eyebrow, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('pt-8 pb-8 sm:pt-12 lg:pt-16', className)}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <div className="mt-3 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-[2.75rem] leading-[1.02] font-light sm:text-6xl">{title}</h1>
        {actions ? <div className="flex shrink-0 gap-3">{actions}</div> : null}
      </div>
      {description ? (
        <div className="mt-4 max-w-xl font-serif text-lg leading-snug text-muted-foreground italic sm:text-xl">
          {description}
        </div>
      ) : null}
    </header>
  )
}
