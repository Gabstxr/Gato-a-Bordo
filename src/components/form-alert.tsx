import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type FormAlertProps = {
  children: ReactNode
  /** `error` interrompe (role="alert"); `warning` é aviso não bloqueante (role="status"). */
  tone?: 'error' | 'warning'
  className?: string
}

/** Mensagem de formulário ou de página, anunciada a leitores de tela. */
export function FormAlert({ children, tone = 'error', className }: FormAlertProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-md border px-4 py-3 text-sm leading-relaxed',
        tone === 'error'
          ? 'border-destructive/30 bg-card text-foreground'
          : 'border-terracotta-deco/50 bg-terracotta-soft text-secondary-foreground',
        className,
      )}
    >
      <TriangleAlert
        aria-hidden="true"
        className={cn(
          'mt-0.5 size-4 shrink-0',
          tone === 'error' ? 'text-destructive' : 'text-terracotta',
        )}
      />
      <div>{children}</div>
    </div>
  )
}
