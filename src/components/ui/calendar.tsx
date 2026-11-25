import { ptBR } from 'react-day-picker/locale'
import { DayPicker, type DayPickerProps } from 'react-day-picker'

import { cn } from '@/lib/utils'

const navButtonClass =
  'inline-flex size-11 items-center justify-center rounded-full text-foreground transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40'

/** Calendário (react-day-picker) em pt-BR, com os tokens do tema. Semana começa no domingo. */
export function Calendar({
  className,
  classNames,
  showOutsideDays = false,
  ...props
}: DayPickerProps) {
  return (
    <DayPicker
      locale={ptBR}
      showOutsideDays={showOutsideDays}
      className={cn('p-1', className)}
      classNames={{
        root: 'w-fit',
        months: 'relative flex flex-col gap-4 sm:flex-row sm:gap-6',
        month: 'flex flex-col gap-2',
        month_caption: 'flex h-11 items-center justify-center px-12',
        caption_label: 'font-serif text-lg capitalize',
        nav: 'absolute inset-x-0 top-0 flex items-center justify-between',
        button_previous: navButtonClass,
        button_next: navButtonClass,
        chevron: 'size-5 fill-current',
        month_grid: 'border-collapse',
        weekdays: 'flex',
        weekday: 'w-11 py-1 text-center text-xs font-medium text-muted-foreground uppercase',
        week: 'mt-1 flex',
        day: 'size-11 p-0 text-center text-sm',
        day_button:
          'inline-flex size-11 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
        today: 'font-semibold underline underline-offset-4',
        selected: 'rounded-full bg-primary text-primary-foreground',
        range_start: 'rounded-r-none!',
        range_end: 'rounded-l-none!',
        range_middle: 'rounded-none! bg-primary-soft! text-foreground!',
        outside: 'text-muted-foreground opacity-50',
        disabled: 'text-muted-foreground opacity-40',
        hidden: 'invisible',
        ...classNames,
      }}
      {...props}
    />
  )
}
