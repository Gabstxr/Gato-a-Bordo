import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/** Largura máxima confortável de leitura e respiro lateral (16/20px no mobile). */
export function PageContainer({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('mx-auto w-full max-w-5xl px-5 sm:px-8 lg:px-12', className)} {...props} />
  )
}
