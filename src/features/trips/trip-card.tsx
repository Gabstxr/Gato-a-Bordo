import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'

import { CoverImage, type CoverTone } from '@/components/cover-image'
import { formatDateRange, formatDuration, tripDurationDays } from '@/lib/dates'

import type { Trip } from './types'

type TripCardProps = {
  trip: Trip
  headingLevel?: 'h2' | 'h3'
  /** Carrega a capa imediatamente (primeiro card acima da dobra). */
  priority?: boolean
}

const TONES: readonly CoverTone[] = ['forest', 'earth', 'sand']

/** Tom estável do placeholder a partir do id, para variar capas sem foto. */
function toneFor(id: string): CoverTone {
  let sum = 0
  for (const char of id) sum += char.charCodeAt(0)
  return TONES[sum % TONES.length] ?? 'forest'
}

/** Card de viagem: foto grande, datas, destino em serifada. Área inteira clicável. */
export function TripCard({ trip, headingLevel = 'h3', priority = false }: TripCardProps) {
  const Heading = headingLevel
  const days = tripDurationDays(trip.startDate, trip.endDate)
  const dateRange = formatDateRange(trip.startDate, trip.endDate)

  return (
    <article className="group relative rounded-lg has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring">
      <CoverImage
        src={trip.cover?.url}
        credit={trip.cover?.kind === 'unsplash' ? trip.cover.credit : undefined}
        alt=""
        ratio="4/3"
        tone={toneFor(trip.id)}
        priority={priority}
        className="rounded-lg"
      />
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          {dateRange ? <p className="eyebrow">{dateRange}</p> : null}
          <Heading className="mt-2 text-2xl leading-tight font-normal sm:text-[1.75rem]">
            <Link
              to={`/viagens/${trip.id}`}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {trip.destination}
            </Link>
          </Heading>
          <p className="mt-1 truncate text-sm text-muted-foreground">
            {trip.title}
            {days ? ` · ${formatDuration(days)}` : null}
          </p>
        </div>
        <ArrowUpRight
          aria-hidden="true"
          className="mt-6 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
          strokeWidth={1.5}
        />
      </div>
    </article>
  )
}
