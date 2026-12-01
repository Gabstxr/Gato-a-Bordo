import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { buildTripDays, formatDayNumeric } from '@/features/itinerary/data/itinerary-days'
import {
  overflowMaskClass,
  scrollChildIntoList,
  useOverflowEdges,
} from '@/hooks/use-overflow-edges'
import { parseDateOnly, toDateOnly } from '@/lib/dates'
import { cn } from '@/lib/utils'

/** A partir de quantos dias a fileira ganha o nome do mês antes de cada mês. */
export const JOURNAL_NAV_MONTHS_FROM = 32

type JournalDayNavProps = {
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  /** Memórias por dia (só os dias que têm alguma). */
  counts: ReadonlyMap<string, number>
  /** Membro: um dia vazio leva a escrever nele. */
  canWrite: boolean
  onJump: (day: string) => void
}

const CHIP =
  'flex min-h-14 min-w-16 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-1.5 transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

const ARROW =
  'hidden size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-xs transition hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 sm:flex'

/**
 * Fileira com todos os dias da viagem, em ordem: um dia com memórias leva até a folha dele; um
 * dia vazio leva a escrever nele (ou só aparece apagado para quem não escreve). A fileira rola na
 * horizontal: as bordas esmaecem do lado que tem mais dias, setas aparecem a partir do `sm`,
 * durante a viagem ela já abre no dia de hoje e, a partir de 32 dias, cada mês ganha o nome antes
 * do primeiro dia dele.
 */
export function JournalDayNav({
  startDate,
  endDate,
  counts,
  canWrite,
  onJump,
}: JournalDayNavProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const [today] = useState(() => toDateOnly(new Date()))
  const overflow = useOverflowEdges(listRef)
  const days = buildTripDays(startDate, endDate)
  const withMonths = days.length >= JOURNAL_NAV_MONTHS_FROM
  const spansYears = startDate.slice(0, 4) !== endDate.slice(0, 4)

  useEffect(() => {
    const list = listRef.current
    const current = list?.querySelector<HTMLElement>('[aria-current="date"]')
    if (list && current) scrollChildIntoList(list, current)
  }, [today, startDate, endDate])

  if (days.length === 0) return null

  function page(direction: 1 | -1) {
    const list = listRef.current
    if (!list || typeof list.scrollBy !== 'function') return
    const reduce =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    list.scrollBy({
      left: direction * list.clientWidth * 0.8,
      behavior: reduce ? 'auto' : 'smooth',
    })
  }

  const scrollable = overflow.start || overflow.end
  const items: ReactNode[] = []
  days.forEach(({ day, number }, index) => {
    if (withMonths && (index === 0 || day.endsWith('-01'))) {
      items.push(
        <li
          key={`mes-${day}`}
          aria-hidden="true"
          className="flex shrink-0 items-center pr-1 pl-2 font-mono text-xs tracking-wide whitespace-nowrap text-muted-foreground uppercase first:pl-0"
        >
          {monthLabel(day, spansYears)}
        </li>,
      )
    }
    items.push(
      <li key={day} className="shrink-0">
        <DayChip
          day={day}
          number={number}
          count={counts.get(day) ?? 0}
          isToday={day === today}
          canWrite={canWrite}
          onJump={onJump}
        />
      </li>,
    )
  })

  return (
    <nav aria-label="Dias da viagem no diário" className="flex items-center gap-2">
      {scrollable ? (
        <button
          type="button"
          disabled={!overflow.start}
          onClick={() => {
            page(-1)
          }}
          className={ARROW}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
          <span className="sr-only">Dias anteriores</span>
        </button>
      ) : null}
      <ul
        ref={listRef}
        className={cn(
          'stagger relative -mx-1 flex min-w-0 flex-1 [scrollbar-width:none] gap-2 overflow-x-auto px-1 py-2 [&::-webkit-scrollbar]:hidden',
          overflowMaskClass(overflow),
        )}
      >
        {items}
      </ul>
      {scrollable ? (
        <button
          type="button"
          disabled={!overflow.end}
          onClick={() => {
            page(1)
          }}
          className={ARROW}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
          <span className="sr-only">Próximos dias</span>
        </button>
      ) : null}
    </nav>
  )
}

type DayChipProps = {
  day: string
  number: number
  count: number
  isToday: boolean
  canWrite: boolean
  onJump: (day: string) => void
}

function DayChip({ day, number, count, isToday, canWrite, onJump }: DayChipProps) {
  const label = (
    <>
      <span className="font-serif text-lg leading-none">Dia {number}</span>
      <span
        className={cn(
          'font-mono text-[0.6875rem]',
          isToday ? 'font-medium text-primary-ink' : 'text-muted-foreground',
        )}
      >
        {isToday ? 'hoje' : formatDayNumeric(day).slice(0, 5)}
      </span>
    </>
  )
  const todayRing = isToday ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : null
  const current = isToday ? 'date' : undefined

  if (count > 0) {
    return (
      <button
        type="button"
        aria-current={current}
        onClick={() => {
          onJump(day)
        }}
        className={cn(
          CHIP,
          'relative border-border bg-card shadow-xs hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft',
          todayRing,
        )}
      >
        {label}
        <span className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-primary font-mono text-[0.625rem] text-primary-foreground">
          {count}
        </span>
        <span className="sr-only">
          {count === 1 ? ', 1 memória' : `, ${String(count)} memórias`}
        </span>
      </button>
    )
  }

  if (canWrite) {
    return (
      <Link
        to={`nova?dia=${day}`}
        aria-current={current}
        className={cn(
          CHIP,
          'group border-dashed border-input text-muted-foreground hover:border-primary hover:text-foreground',
          todayRing,
        )}
      >
        {label}
        <Plus aria-hidden="true" className="size-3 transition-transform group-hover:rotate-90" />
        <span className="sr-only">: escrever neste dia</span>
      </Link>
    )
  }

  return (
    <span
      aria-current={current}
      className={cn(CHIP, 'border-dashed border-border opacity-60', todayRing)}
    >
      {label}
      <span className="sr-only">: sem memórias</span>
    </span>
  )
}

/** "dezembro" (ou "dez. de 2026" quando a viagem atravessa o ano). */
function monthLabel(day: string, withYear: boolean): string {
  const date = parseDateOnly(day)
  if (!date) return ''
  const options: Intl.DateTimeFormatOptions = withYear
    ? { month: 'short', year: 'numeric' }
    : { month: 'long' }
  return new Intl.DateTimeFormat('pt-BR', options).format(date)
}
