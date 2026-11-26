import { CalendarDays } from 'lucide-react'
import { useState, type Ref } from 'react'
import type { DateRange } from 'react-day-picker'

import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { fieldControlClass } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useMediaQuery } from '@/hooks/use-media-query'
import {
  formatDateRange,
  formatDuration,
  parseDateOnly,
  toDateOnly,
  tripDurationDays,
} from '@/lib/dates'
import { cn } from '@/lib/utils'

type DateRangeFieldProps = {
  id: string
  /** `YYYY-MM-DD` ou vazio. */
  start: string
  /** `YYYY-MM-DD` ou vazio. */
  end: string
  onChange: (start: string, end: string) => void
  onBlur?: () => void
  /** Ref do botão (o react-hook-form foca o campo com erro ao enviar). */
  buttonRef?: Ref<HTMLButtonElement>
  disabled?: boolean
  'aria-describedby'?: string | undefined
  'aria-invalid'?: boolean
}

/** Texto do botão: "3 – 10 de mai. de 2027 · 8 dias". */
function summarize(start: string, end: string): string | null {
  if (!start) return null
  if (!end) return `${formatDateRange(start, start)} · escolha a volta`
  const range = formatDateRange(start, end)
  const days = tripDurationDays(start, end)
  if (!range || days === null) return `${start} → ${end}`
  return `${range} · ${formatDuration(days)}`
}

/**
 * Seletor de intervalo (ida → volta) em popover. Um clique escolhe a ida e o seguinte a volta
 * (fecha sozinho). Um clique antes da ida atual recomeça a escolha. 1 mês no celular, 2 no desktop.
 */
export function DateRangeField({
  id,
  start,
  end,
  onChange,
  onBlur,
  buttonRef,
  disabled = false,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
}: DateRangeFieldProps) {
  const [open, setOpen] = useState(false)
  // Rascunho durante a escolha: só a ida definida = aguardando a volta.
  const [draft, setDraft] = useState<DateRange | undefined>(undefined)
  const [today] = useState(() => new Date())
  const wide = useMediaQuery('(min-width: 768px)')

  const startDate = parseDateOnly(start) ?? undefined
  const endDate = parseDateOnly(end) ?? undefined
  const selected: DateRange | undefined =
    draft ?? (startDate ? { from: startDate, to: endDate } : undefined)
  const waitingForEnd = Boolean(draft?.from && !draft.to)
  const summary = summarize(start, end)

  function handleOpenChange(next: boolean) {
    setOpen(next)
    setDraft(undefined)
    if (!next) onBlur?.()
  }

  function handleDayClick(day: Date) {
    if (draft?.from && !draft.to && day >= draft.from) {
      onChange(toDateOnly(draft.from), toDateOnly(day))
      handleOpenChange(false)
      return
    }
    // Primeiro clique (ou clique antes da ida): define a ida e espera a volta.
    setDraft({ from: day, to: undefined })
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          ref={buttonRef}
          disabled={disabled}
          aria-labelledby={`${id}-rotulo ${id}-resumo`}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          className={cn(
            fieldControlClass,
            'cursor-pointer items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-ring',
          )}
        >
          <CalendarDays
            aria-hidden="true"
            className="size-5 shrink-0 text-primary-ink"
            strokeWidth={1.5}
          />
          <span
            id={`${id}-resumo`}
            className={cn('truncate', !summary && 'text-muted-foreground/80')}
          >
            {summary ?? 'Escolher ida e volta'}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label="Escolher as datas da viagem" className="w-auto">
        <p role="status" className="px-2 pb-1 text-sm text-muted-foreground">
          {waitingForEnd ? 'Agora escolha a data de volta.' : 'Escolha a data de ida.'}
        </p>
        <Calendar
          mode="range"
          selected={selected}
          onDayClick={handleDayClick}
          numberOfMonths={wide ? 2 : 1}
          defaultMonth={startDate ?? today}
        />
        <div className="flex justify-end border-t border-border pt-2">
          <Button
            type="button"
            variant="ghost"
            disabled={!start && !end && !draft}
            onClick={() => {
              onChange('', '')
              handleOpenChange(false)
            }}
          >
            Limpar datas
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
