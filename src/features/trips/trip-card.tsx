import { ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { CoverImage, type CoverTone } from '@/components/cover-image'
import { Stamp } from '@/components/stamp'
import { TicketCard } from '@/components/ticket-card'
import { formatDateRange, formatDuration, toDateOnly, tripDurationDays } from '@/lib/dates'

import { tripStub } from './trip-stub'
import type { Trip } from './types'

type TripCardProps = {
  trip: Trip
  headingLevel?: 'h2' | 'h3'
  /** `ticket`: bilhete com carimbo e canhoto; `mini`: cartão compacto para coleções. */
  variant?: 'ticket' | 'mini'
  /** Carrega a capa imediatamente (primeiro card acima da dobra). */
  priority?: boolean
  /** Hoje (`YYYY-MM-DD`), para o canhoto; por padrão, a data local. */
  today?: string
}

const TONES: readonly CoverTone[] = ['forest', 'earth', 'sand']

/** Tom estável do placeholder a partir do id, para variar capas sem foto. */
function toneFor(id: string): CoverTone {
  let sum = 0
  for (const char of id) sum += char.charCodeAt(0)
  return TONES[sum % TONES.length] ?? 'forest'
}

/** Card de viagem. Área inteira clicável; o destino é o link. */
export function TripCard({
  trip,
  headingLevel = 'h3',
  variant = 'ticket',
  priority = false,
  today,
}: TripCardProps) {
  const Heading = headingLevel
  const [fallbackToday] = useState(() => toDateOnly(new Date()))
  const days = tripDurationDays(trip.startDate, trip.endDate)
  const dateRange = formatDateRange(trip.startDate, trip.endDate)

  if (variant === 'mini') {
    return (
      <article className="group relative rounded-xl has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-4 has-[a:focus-visible]:outline-ring">
        <CoverImage
          src={trip.cover?.url}
          credit={trip.cover?.kind === 'unsplash' ? trip.cover.credit : undefined}
          alt=""
          ratio="4/3"
          tone={toneFor(trip.id)}
          placeholderLabel={null}
          priority={priority}
          className="rounded-xl transition-opacity group-hover:opacity-90"
        />
        <Heading className="mt-3 text-xl leading-tight">
          <Link
            to={`/viagens/${trip.id}`}
            className="outline-none after:absolute after:inset-0 after:content-['']"
          >
            {trip.destination}
          </Link>
        </Heading>
        {dateRange ? (
          <p className="mt-1 font-mono text-xs text-muted-foreground">{dateRange}</p>
        ) : null}
      </article>
    )
  }

  const stub = tripStub(trip, today ?? fallbackToday)

  return (
    <TicketCard
      image={
        <CoverImage
          src={trip.cover?.url}
          credit={trip.cover?.kind === 'unsplash' ? trip.cover.credit : undefined}
          alt=""
          ratio="4/3"
          tone={toneFor(trip.id)}
          placeholderLabel={null}
          priority={priority}
        />
      }
      overlay={<Stamp className="absolute top-3 right-3">{trip.destination}</Stamp>}
      stub={
        stub ? (
          <>
            <span className="font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase">
              {stub.top}
            </span>
            <span className="font-serif text-3xl leading-none">{stub.value}</span>
            <span className="font-mono text-[0.6875rem] tracking-wider text-muted-foreground uppercase">
              {stub.bottom}
            </span>
          </>
        ) : undefined
      }
    >
      {dateRange ? <p className="font-mono text-xs text-muted-foreground">{dateRange}</p> : null}
      <Heading className="mt-1.5 text-2xl leading-tight sm:text-[1.75rem]">
        <Link
          to={`/viagens/${trip.id}`}
          className="outline-none after:absolute after:inset-0 after:content-['']"
        >
          {trip.destination}
        </Link>
      </Heading>
      <p className="mt-1 flex items-center gap-1 truncate text-sm text-muted-foreground">
        <span className="truncate">
          {trip.title}
          {days ? ` · ${formatDuration(days)}` : null}
        </span>
        <ArrowUpRight
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-ink"
          strokeWidth={1.5}
        />
      </p>
    </TicketCard>
  )
}
