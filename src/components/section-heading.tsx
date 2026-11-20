import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type SectionHeadingProps = {
  id: string
  title: string
  /** Numeração editorial, ex.: "01". */
  number?: string
  eyebrow?: string
  description?: ReactNode
  className?: string
}

/** Cabeçalho de seção (h2) com linha fina, numeração e rótulo. */
export function SectionHeading({
  id,
  title,
  number,
  eyebrow,
  description,
  className,
}: SectionHeadingProps) {
  return (
    <div className={cn('border-t border-foreground/15 pt-4', className)}>
      <div className="flex items-baseline gap-3">
        {number ? (
          <span aria-hidden="true" className="font-serif text-sm text-terracotta italic">
            {number}
          </span>
        ) : null}
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      </div>
      <h2 id={id} className="mt-3 text-[1.875rem] leading-tight font-normal sm:text-4xl">
        {title}
      </h2>
      {description ? (
        <div className="mt-2 max-w-xl text-[0.9375rem] leading-relaxed text-muted-foreground">
          {description}
        </div>
      ) : null}
    </div>
  )
}
