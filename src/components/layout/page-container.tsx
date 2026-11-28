import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

/** Largura máxima da página (1280px) e respiro lateral (20px no mobile); textos longos limitam a própria largura. */
export function PageContainer({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-12', className)} {...props} />
  )
}
