import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/** Classes compartilhadas por campos de texto e selects nativos. */
export const fieldControlClass =
  'flex h-12 w-full min-w-0 rounded-md border border-input bg-card px-4 text-base text-foreground transition-colors placeholder:text-muted-foreground/80 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive sm:text-[0.9375rem]'

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} className={cn(fieldControlClass, className)} {...props} />
}
