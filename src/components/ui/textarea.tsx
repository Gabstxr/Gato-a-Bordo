import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

import { fieldControlClass } from './input'

/** `<textarea>` com o visual dos campos. */
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(fieldControlClass, 'h-auto min-h-28 resize-y py-3 leading-relaxed', className)}
      {...props}
    />
  )
}
