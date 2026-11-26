import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

type LuggageTagProps = ComponentProps<'span'>

/**
 * Etiqueta de bagagem: pílula com um "furo" à esquerda e texto em DM Mono. Serve para metadados
 * curtos e reais (datas da viagem, código de reserva), nunca para texto corrido. O furo é
 * decorativo (`aria-hidden`); o texto fica no próprio elemento, legível por leitores de tela.
 */
export function LuggageTag({ className, children, ...props }: LuggageTagProps) {
  return (
    <span
      className={cn(
        'inline-flex w-fit max-w-full items-center gap-2 rounded-l-md rounded-r-full bg-secondary py-1 pr-3 pl-2 font-mono text-xs leading-5 break-all text-secondary-foreground',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="size-1.5 shrink-0 rounded-full border-[1.5px] border-muted-foreground"
      />
      {children}
    </span>
  )
}
