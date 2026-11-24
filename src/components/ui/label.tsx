import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    // oxlint-disable-next-line jsx-a11y/label-has-associated-control -- htmlFor vem por props
    <label className={cn('text-sm font-medium text-foreground', className)} {...props} />
  )
}
