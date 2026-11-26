import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/** Superfície discreta: borda fina, sombra quase nula, raio médio. */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-border bg-card text-card-foreground shadow-xs shadow-foreground/5 dark:shadow-none',
        className,
      )}
      {...props}
    />
  )
}
