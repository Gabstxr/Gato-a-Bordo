import { Eye, EyeOff } from 'lucide-react'
import { useState, type ComponentProps } from 'react'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'>

/**
 * Campo de senha com botão de mostrar/ocultar (44px, `aria-pressed`). Colar e o gerenciador de
 * senhas continuam funcionando: o campo só troca entre `password` e `text`.
 */
export function PasswordInput({ className, disabled, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false)
  const Icon = visible ? EyeOff : Eye

  return (
    <div className="relative">
      <Input
        {...props}
        disabled={disabled}
        type={visible ? 'text' : 'password'}
        className={cn('pr-12', className)}
      />
      <button
        type="button"
        aria-label="Mostrar senha"
        aria-pressed={visible}
        aria-controls={props.id}
        disabled={disabled}
        onClick={() => {
          setVisible((value) => !value)
        }}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
      >
        <Icon aria-hidden="true" className="size-5" strokeWidth={1.6} />
      </button>
    </div>
  )
}
