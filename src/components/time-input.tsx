import { Clock } from 'lucide-react'
import { useRef, type ComponentProps, type Ref } from 'react'

import { fieldControlClass } from '@/components/ui/input'
import { cn } from '@/lib/utils'

type TimeInputProps = Omit<ComponentProps<'input'>, 'type'>

/**
 * Campo de horário (`<input type="time">`) com o relógio sempre no fim do campo, igual ao
 * chevron dos selects. O ícone nativo do Chrome/Edge (que fica colado no texto e some no tema
 * escuro) vira uma área transparente sobre o relógio desenhado; clicar em qualquer ponto do campo
 * abre o seletor do navegador, e digitar continua funcionando.
 */
export function TimeInput({ className, ref, onClick, ...props }: TimeInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  function setRefs(node: HTMLInputElement | null) {
    inputRef.current = node
    assignRef(ref, node)
  }

  return (
    <div className="relative">
      <input
        {...props}
        ref={setRefs}
        type="time"
        onClick={(event) => {
          onClick?.(event)
          if (event.defaultPrevented || props.disabled || props.readOnly) return
          openPicker(inputRef.current)
        }}
        className={cn(
          fieldControlClass,
          'cursor-pointer pr-12 tabular-nums',
          // Ícone nativo: invisível e esticado sobre o relógio, para o clique nele abrir o seletor.
          '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-12 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0',
          className,
        )}
      />
      <Clock
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  )
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) ref.current = value
}

/** `showPicker` falha fora de um gesto do usuário ou em navegadores sem suporte: aí só digita. */
function openPicker(input: HTMLInputElement | null) {
  if (!input || typeof input.showPicker !== 'function') return
  try {
    input.showPicker()
  } catch {
    // Sem seletor (ex.: Safari antigo, iframe sem permissão): o campo continua editável.
  }
}
