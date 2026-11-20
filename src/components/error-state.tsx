import { RotateCw, TriangleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type ErrorStateProps = {
  title?: string
  description?: string
  onRetry?: () => void
  className?: string
}

export function ErrorState({
  title = 'Não foi possível carregar',
  description = 'Algo deu errado ao buscar as informações. Verifique sua conexão e tente de novo.',
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn('rounded-lg border border-destructive/30 bg-card px-6 py-8', className)}
    >
      <div className="flex items-start gap-3">
        <TriangleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-destructive" />
        <div>
          <p className="font-serif text-xl">{title}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
          {onRetry ? (
            <Button variant="outline" className="mt-5" onClick={onRetry}>
              <RotateCw aria-hidden="true" />
              Tentar de novo
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
