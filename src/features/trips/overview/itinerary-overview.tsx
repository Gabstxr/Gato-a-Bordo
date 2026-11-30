import { TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'

import { formatDayHeading } from '@/features/itinerary/data/itinerary-days'
import { describeTime } from '@/features/itinerary/data/itinerary-time'

import type { Loadable } from './loadable'
import type { ItineraryOverview as ItineraryOverviewData } from './overview-data'
import { OverviewPanel } from './overview-panel'

type ItineraryOverviewProps = {
  state: Loadable<ItineraryOverviewData>
}

/** "Roteiro dia a dia": os primeiros dias com os primeiros itens de cada um. */
export function ItineraryOverview({ state }: ItineraryOverviewProps) {
  return (
    <OverviewPanel
      id="overview-itinerary"
      title="Roteiro dia a dia"
      state={state}
      loadingLabel="o roteiro"
      errorTitle="Não conseguimos carregar o roteiro"
      link={{ to: 'roteiro', label: 'Ver roteiro' }}
    >
      {(data) =>
        data.days.length === 0 ? (
          <p className="text-sm text-muted-foreground">As datas da viagem não formam dias.</p>
        ) : (
          <>
            <ol className="divide-y divide-border">
              {data.days.map((day) => (
                <li key={day.day} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <Link
                      to={{ pathname: 'roteiro', hash: `dia-${day.day}` }}
                      className="-my-2.5 inline-flex min-h-11 items-center font-mono text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {formatDayHeading(day.day, day.number)}
                    </Link>
                    {day.hasConflict ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                        <TriangleAlert aria-hidden="true" className="size-3.5 text-terracotta" />
                        Conflito de horário
                      </span>
                    ) : null}
                  </div>
                  {day.items.length === 0 ? (
                    <p className="mt-1 text-sm text-muted-foreground italic">Nada planejado</p>
                  ) : (
                    <ul className="mt-1 space-y-1">
                      {day.items.map((item) => {
                        const time = describeTime(item.startsAt, item.endsAt)
                        return (
                          <li key={item.id} className="flex gap-3 text-[0.9375rem]">
                            <span className="w-12 shrink-0 font-mono text-sm text-muted-foreground tabular-nums">
                              <span aria-hidden="true">{time.start ?? '—'}</span>
                              <span className="sr-only">{time.spoken}:</span>
                            </span>
                            <span className="min-w-0 break-words">{item.title}</span>
                          </li>
                        )
                      })}
                      {day.moreItems > 0 ? (
                        <li className="pl-15 text-xs text-muted-foreground">
                          +{day.moreItems} {day.moreItems === 1 ? 'item' : 'itens'}
                        </li>
                      ) : null}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
            {data.moreDays > 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                +{data.moreDays} {data.moreDays === 1 ? 'dia' : 'dias'}
              </p>
            ) : null}
          </>
        )
      }
    </OverviewPanel>
  )
}
