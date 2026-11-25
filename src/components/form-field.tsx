import type { ReactNode } from 'react'

import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export interface FieldControlProps {
  id: string
  'aria-describedby': string | undefined
  'aria-invalid': boolean
}

type FormFieldProps = {
  id: string
  label: string
  /** Texto de apoio, sempre visível. */
  hint?: ReactNode
  /** Mensagem de erro do campo. */
  error?: string | undefined
  /** Indica "(opcional)" ao lado do rótulo. */
  optional?: boolean
  className?: string
  /** Recebe as props de acessibilidade a aplicar no controle. */
  children: (control: FieldControlProps) => ReactNode
}

/** Rótulo + controle + dica + erro, ligados por `htmlFor` e `aria-describedby`. */
export function FormField({
  id,
  label,
  hint,
  error,
  optional = false,
  className,
  children,
}: FormFieldProps) {
  const hintId = hint ? `${id}-dica` : undefined
  const errorId = error ? `${id}-erro` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id} id={`${id}-rotulo`}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground"> (opcional)</span> : null}
      </Label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': Boolean(error) })}
      {hint ? (
        <p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
