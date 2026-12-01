import { Plus } from 'lucide-react'
import { Link } from 'react-router'

import { buildTripDays, formatDayNumeric } from '@/features/itinerary/data/itinerary-days'
import { cn } from '@/lib/utils'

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

/**
 * Fileira com todos os dias da viagem, em ordem: um dia com memórias leva até a folha dele; um
 * dia vazio leva a escrever nele (ou só aparece apagado para quem não escreve). Rola na
 * horizontal em telas estreitas.
 */
export function JournalDayNav({
  startDate,
  endDate,
  counts,
  canWrite,
  onJump,
}: JournalDayNavProps) {
  const days = buildTripDays(startDate, endDate)
  if (days.length === 0) return null

  return (
    <nav aria-label="Dias da viagem no diário">
      <ul className="stagger -mx-1 flex [scrollbar-width:none] gap-2 overflow-x-auto px-1 py-1">
        {days.map(({ day, number }) => {
          const count = counts.get(day) ?? 0
          const date = formatDayNumeric(day).slice(0, 5)
          const label = (
            <>
              <span className="font-serif text-lg leading-none">Dia {number}</span>
              <span className="font-mono text-[0.6875rem] text-muted-foreground">{date}</span>
            </>
          )
          const base =
            'flex min-h-14 min-w-16 flex-col items-center justify-center gap-1 rounded-xl border px-3 py-1.5 transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

          if (count > 0) {
            return (
              <li key={day} className="shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onJump(day)
                  }}
                  className={cn(
                    base,
                    'relative border-border bg-card shadow-xs hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft',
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
              </li>
            )
          }

          if (canWrite) {
            return (
              <li key={day} className="shrink-0">
                <Link
                  to={`nova?dia=${day}`}
                  className={cn(
                    base,
                    'group border-dashed border-input text-muted-foreground hover:border-primary hover:text-foreground',
                  )}
                >
                  {label}
                  <Plus
                    aria-hidden="true"
                    className="size-3 transition-transform group-hover:rotate-90"
                  />
                  <span className="sr-only">: escrever neste dia</span>
                </Link>
              </li>
            )
          }

          return (
            <li key={day} className="shrink-0">
              <span className={cn(base, 'border-dashed border-border opacity-60')}>
                {label}
                <span className="sr-only">: sem memórias</span>
              </span>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
