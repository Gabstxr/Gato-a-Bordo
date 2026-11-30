import { Clock } from 'lucide-react'
import { useEffect, useId, useRef, useState, type Ref } from 'react'

import { fieldControlClass } from '@/components/ui/input'
import { formatTime, minutesOf, parseTimeText, timeOptions } from '@/lib/time-text'
import { cn } from '@/lib/utils'

/** Intervalo da lista de horários, em minutos. */
const STEP = 15
/** Sem valor, a lista abre perto do começo de um dia de passeio. */
const DEFAULT_TIME = '09:00'

type TimeFieldProps = {
  id: string
  name?: string
  /** `HH:MM` ou o texto em digitação; vazio = sem horário. */
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  ref?: Ref<HTMLInputElement>
  disabled?: boolean
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  /** A lista começa logo depois deste horário (ex.: o início, no campo do fim). */
  listAfter?: string
  /** Texto curto ao lado de cada opção (ex.: a duração, "1 h"). */
  optionHint?: (time: string) => string | undefined
}

/**
 * Campo de horário digitável com lista de sugestões (combobox). Aceita "9", "930", "9h30" e
 * "21:05" e, ao sair do campo, grava `HH:MM`; o que não der para ler fica como digitado para a
 * validação apontar. Clique no campo ou no relógio, ou seta para baixo, abre a lista de 15 em 15
 * minutos; setas, Enter e Esc funcionam como num select.
 */
export function TimeField({
  id,
  name,
  value,
  onChange,
  onBlur,
  ref,
  disabled = false,
  listAfter,
  optionHint,
  ...aria
}: TimeFieldProps) {
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const options = timeOptions(STEP, listAfter)

  /** Opção a destacar ao abrir: o horário digitado (ou o próximo da grade), senão uma sugestão. */
  function indexNear(text: string): number {
    const typed = minutesOf(parseTimeText(text) ?? '')
    if (typed !== null)
      return Math.max(options.indexOf(formatTime(Math.ceil(typed / STEP) * STEP)), 0)
    // Fim sem valor: uma hora depois do início. Início sem valor: o começo de um dia de passeio.
    if (listAfter !== undefined && minutesOf(listAfter) !== null) return 60 / STEP - 1
    return Math.max(options.indexOf(DEFAULT_TIME), 0)
  }

  function openList(text = value) {
    if (disabled) return
    setActive(indexNear(text))
    setOpen(true)
  }

  function choose(time: string) {
    onChange(time)
    setOpen(false)
  }

  // Clique fora fecha a lista mesmo se o campo não tiver recebido foco de verdade.
  useEffect(() => {
    if (!open) return
    function closeOnOutside(event: PointerEvent) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
    }
  }, [open])

  // Ao abrir, a opção destacada fica no meio da lista; depois, as setas só a mantêm à vista.
  // Rola só a lista (scrollTop), nunca a página.
  const centeredRef = useRef(false)
  useEffect(() => {
    if (!open) {
      centeredRef.current = false
      return
    }
    const list = listRef.current
    const option = list?.children[active]
    if (!list || !(option instanceof HTMLElement)) return
    if (!centeredRef.current) {
      centeredRef.current = true
      list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2
    } else if (option.offsetTop < list.scrollTop) {
      list.scrollTop = option.offsetTop
    } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
    }
  }, [open, active])

  const activeId = open && active >= 0 ? `${listId}-${String(active)}` : undefined

  return (
    <div ref={rootRef} className="relative">
      <input
        {...aria}
        ref={ref}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="--:--"
        maxLength={5}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={activeId}
        disabled={disabled}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          openList(event.target.value)
        }}
        onClick={() => {
          if (!open) openList()
        }}
        onBlur={() => {
          setOpen(false)
          const parsed = parseTimeText(value)
          if (parsed !== null && parsed !== value) onChange(parsed)
          onBlur?.()
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) {
              openList()
              return
            }
            const delta = event.key === 'ArrowDown' ? 1 : -1
            setActive((current) => Math.min(Math.max(current + delta, 0), options.length - 1))
          } else if (event.key === 'Enter' && open) {
            event.preventDefault()
            const time = options[active]
            if (time !== undefined) choose(time)
          } else if (event.key === 'Escape' && open) {
            // Fecha só a lista, não o diálogo em volta.
            event.preventDefault()
            event.stopPropagation()
            setOpen(false)
          }
        }}
        className={cn(fieldControlClass, 'pr-12 tabular-nums')}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        // Mantém o foco no campo: o clique só abre ou fecha a lista.
        onMouseDown={(event) => {
          event.preventDefault()
        }}
        onClick={() => {
          if (open) setOpen(false)
          else openList()
        }}
        className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted-foreground disabled:pointer-events-none"
      >
        <Clock className="size-4" />
      </button>

      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Horários"
        hidden={!open}
        className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-64 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
      >
        {open
          ? options.map((time, index) => {
              const hint = optionHint?.(time)
              return (
                <li
                  key={time}
                  id={`${listId}-${String(index)}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(event) => {
                    // Sem isso o campo perde o foco e a lista fecha antes do clique.
                    event.preventDefault()
                  }}
                  onMouseMove={() => {
                    if (index !== active) setActive(index)
                  }}
                  onClick={() => {
                    choose(time)
                  }}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 font-mono text-sm tabular-nums',
                    index === active && 'bg-accent',
                    time === value && 'font-medium text-primary-ink',
                  )}
                >
                  <span>{time}</span>
                  {hint ? (
                    <span className="font-sans text-xs text-muted-foreground">{hint}</span>
                  ) : null}
                </li>
              )
            })
          : null}
      </ul>
    </div>
  )
}
