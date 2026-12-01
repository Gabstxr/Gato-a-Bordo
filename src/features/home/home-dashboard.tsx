import { ArrowRight, Compass } from 'lucide-react'
import { Link } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Illustration } from '@/components/illustration'
import { SectionHeading } from '@/components/section-heading'
import { Button } from '@/components/ui/button'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { useProfile } from '@/features/auth/use-profile'
import type { TripbookClient } from '@/lib/supabase'
import { getNextTrip } from '@/features/trips/get-next-trip'
import { NewTripLink } from '@/features/trips/new-trip-link'
import { nextTripHeadline } from '@/features/trips/next-trip-headline'
import { TripCard } from '@/features/trips/trip-card'
import { TripCardSkeleton } from '@/features/trips/trip-card-skeleton'
import type { Trip } from '@/features/trips/types'
import { useTrips } from '@/features/trips/use-trips'
import { formatLongDay, getGreeting, toDateOnly } from '@/lib/dates'

/** Viagens na coleção do Início; as demais ficam em "Ver todas as viagens". */
const COLLECTION_LIMIT = 6

type HomeDashboardProps = {
  now: Date
}

/** Início para quem está logado: saudação com o nome e a próxima viagem real. */
export function HomeDashboard({ now }: HomeDashboardProps) {
  const auth = useAuth()
  return (
    <>
      <section
        aria-labelledby="home-title"
        className="flex items-end justify-between gap-6 pt-8 sm:pt-12 lg:pt-16"
      >
        <div className="min-w-0">
          <p className="font-mono text-sm tracking-wide text-muted-foreground">
            {formatLongDay(now)}
          </p>
          {auth.status === 'signed-in' ? (
            <NamedGreeting now={now} client={auth.client} userId={auth.user.id} />
          ) : (
            <Greeting text={`${getGreeting(now)}.`} />
          )}
          <p className="mt-5 max-w-xl font-serif text-xl leading-snug text-muted-foreground italic sm:text-2xl">
            Seu caderno de viagens, aberto na próxima página.
          </p>
        </div>
        {/* O único gato da tela: à noite ele dorme na mala; de dia, olha pela janela do avião. */}
        <Illustration
          name={getGreeting(now) === 'Boa noite' ? 'gato-dormindo-mala' : 'gato-janela-aviao'}
          className="w-20 shrink-0 animate-float text-foreground/80 sm:w-32 lg:w-40"
        />
      </section>

      <NextTripSection today={toDateOnly(now)} />
    </>
  )
}

function Greeting({ text }: { text: string }) {
  return (
    <h1
      id="home-title"
      className="mt-3 text-[2.75rem] leading-[1] sm:text-[4.25rem] lg:text-[5rem]"
    >
      {text}
    </h1>
  )
}

/** Primeiro nome do perfil; sem perfil (ainda carregando ou com erro), só a saudação. */
function NamedGreeting({
  now,
  client,
  userId,
}: {
  now: Date
  client: TripbookClient
  userId: string
}) {
  const { profile } = useProfile(client, userId)
  const firstName = profile?.displayName.trim().split(/\s+/)[0]
  const greeting = getGreeting(now)
  return <Greeting text={firstName ? `${greeting}, ${firstName}.` : `${greeting}.`} />
}

/** Coleção das outras viagens (reais), em cartões compactos. Some quando não há outras. */
function TripCollection({ trips }: { trips: readonly Trip[] }) {
  if (trips.length === 0) return null
  const shown = trips.slice(0, COLLECTION_LIMIT)
  return (
    <section aria-labelledby="collection-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="collection-title" className="text-2xl leading-tight sm:text-3xl">
          Sua coleção
        </h3>
        {trips.length > shown.length ? (
          <Button asChild variant="link" size="inline" className="min-h-11 text-sm">
            <Link to="/viagens">
              Ver todas as viagens
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        ) : null}
      </div>
      <ul className="stagger mt-5 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3">
        {shown.map((trip) => (
          <li key={trip.id}>
            <TripCard trip={trip} variant="mini" />
          </li>
        ))}
      </ul>
    </section>
  )
}

function NextTripSection({ today }: { today: string }) {
  const { trips, status, retry, error } = useTrips()
  const nextTrip = status === 'ready' ? getNextTrip(trips, today) : undefined
  const headline = nextTrip
    ? nextTripHeadline(nextTrip, today)
    : { eyebrow: 'Agenda', title: 'Sua próxima viagem' }

  return (
    <section
      aria-labelledby="next-trip-title"
      aria-busy={status === 'loading'}
      className="mt-14 sm:mt-20"
    >
      <SectionHeading
        id="next-trip-title"
        number="01"
        eyebrow={headline.eyebrow}
        title={headline.title}
      />
      <div className="mt-6">
        {status === 'loading' ? (
          <div className="max-w-md">
            <span className="sr-only">Carregando viagens…</span>
            <TripCardSkeleton />
          </div>
        ) : status === 'unavailable' ? (
          <BackendNotConfigured headingLevel="h3" />
        ) : status === 'error' ? (
          <ErrorState title="Não conseguimos carregar suas viagens" error={error} onRetry={retry} />
        ) : nextTrip ? (
          <div className="grid gap-12">
            <div className="max-w-md">
              <TripCard trip={nextTrip} priority today={today} />
            </div>
            <TripCollection trips={trips.filter((trip) => trip.id !== nextTrip.id)} />
          </div>
        ) : (
          <EmptyState
            icon={Compass}
            headingLevel="h3"
            title="Nenhuma viagem marcada por enquanto"
            description={<p>Sua próxima viagem aparece aqui.</p>}
            action={<NewTripLink />}
          />
        )}
      </div>
    </section>
  )
}
