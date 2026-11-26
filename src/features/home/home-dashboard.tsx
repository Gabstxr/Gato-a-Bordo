import { Compass } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { SectionHeading } from '@/components/section-heading'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { ExamplePreviewCard } from '@/features/trips/example-preview-card'
import { getNextTrip } from '@/features/trips/get-next-trip'
import { NewTripLink } from '@/features/trips/new-trip-link'
import { NotebookIndex } from '@/features/trips/notebook-index'
import { TripCard } from '@/features/trips/trip-card'
import { TripCardSkeleton } from '@/features/trips/trip-card-skeleton'
import { useTrips } from '@/features/trips/use-trips'
import { formatLongDay, getGreeting, toDateOnly } from '@/lib/dates'

type HomeDashboardProps = {
  now: Date
}

/** Início para quem está logado: saudação e a próxima viagem real. */
export function HomeDashboard({ now }: HomeDashboardProps) {
  return (
    <>
      <section aria-labelledby="home-title" className="pt-8 sm:pt-12 lg:pt-16">
        <p className="eyebrow">{formatLongDay(now)}</p>
        <h1
          id="home-title"
          className="mt-3 text-[3.25rem] leading-[0.95] font-light sm:text-7xl lg:text-[5.5rem]"
        >
          {getGreeting(now)}.
        </h1>
        <p className="mt-5 max-w-xl font-serif text-xl leading-snug text-muted-foreground italic sm:text-2xl">
          Seu caderno de viagens, aberto na próxima página.
        </p>
      </section>

      <NextTripSection today={toDateOnly(now)} />

      <section aria-labelledby="notebooks-title" className="mt-16 sm:mt-20">
        <SectionHeading
          id="notebooks-title"
          number="02"
          eyebrow="Índice"
          title="Quatro cadernos por viagem"
          description="Toque em um caderno para vê-lo na pré-visualização de exemplo."
        />
        <div className="mt-6">
          <NotebookIndex />
        </div>
      </section>
    </>
  )
}

function NextTripSection({ today }: { today: string }) {
  const { trips, status, retry, error } = useTrips()
  const nextTrip = status === 'ready' ? getNextTrip(trips, today) : undefined

  return (
    <section
      aria-labelledby="next-trip-title"
      aria-busy={status === 'loading'}
      className="mt-14 sm:mt-20"
    >
      <SectionHeading id="next-trip-title" number="01" eyebrow="Agenda" title="Próxima viagem" />
      <div className="mt-6">
        {status === 'loading' ? (
          <div className="max-w-md">
            <span className="sr-only">Carregando viagens…</span>
            <TripCardSkeleton />
          </div>
        ) : status === 'unavailable' ? (
          <BackendNotConfigured headingLevel="h3" />
        ) : status === 'error' ? (
          <ErrorState
            title="Não foi possível carregar suas viagens"
            error={error}
            onRetry={retry}
          />
        ) : nextTrip ? (
          <div className="max-w-md">
            <TripCard trip={nextTrip} priority />
          </div>
        ) : (
          <div className="grid gap-8">
            <EmptyState
              icon={Compass}
              headingLevel="h3"
              title="Nenhuma viagem marcada por enquanto"
              description={
                <p>
                  Quando houver uma viagem pela frente, ela aparece aqui com capa, datas e duração.
                </p>
              }
              action={<NewTripLink />}
            />
            {trips.length === 0 ? <ExamplePreviewCard /> : null}
          </div>
        )}
      </div>
    </section>
  )
}
