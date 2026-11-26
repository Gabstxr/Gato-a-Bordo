import { Map as MapIcon } from 'lucide-react'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { SectionHeading } from '@/components/section-heading'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { ExamplePreviewCard } from '@/features/trips/example-preview-card'
import { NewTripLink } from '@/features/trips/new-trip-link'
import { TripCard } from '@/features/trips/trip-card'
import { TripCardSkeleton } from '@/features/trips/trip-card-skeleton'
import { useTrips } from '@/features/trips/use-trips'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Rota protegida: só renderiza com sessão (ver `RequireAuth`). */
export function TripsPage() {
  useDocumentTitle('Viagens')
  const { trips, status, retry, error } = useTrips()
  const canCreate = status === 'ready' || status === 'error'

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader
        eyebrow="Arquivo"
        title="Viagens"
        description="Cada viagem é um caderno: capa, roteiro, lugares, contas e memórias."
        actions={canCreate && trips.length > 0 ? <NewTripLink /> : undefined}
      />

      <section aria-labelledby="trips-list-title" aria-busy={status === 'loading'}>
        <h2 id="trips-list-title" className="sr-only">
          Suas viagens
        </h2>

        {status === 'loading' ? (
          <>
            <span className="sr-only">Carregando viagens…</span>
            <div className="grid gap-10 sm:grid-cols-2">
              <TripCardSkeleton />
              <TripCardSkeleton />
            </div>
          </>
        ) : status === 'unavailable' ? (
          <BackendNotConfigured headingLevel="h3" />
        ) : status === 'error' ? (
          <ErrorState
            title="Não foi possível carregar suas viagens"
            error={error}
            onRetry={retry}
          />
        ) : trips.length > 0 ? (
          <ul className="grid gap-x-8 gap-y-12 sm:grid-cols-2">
            {trips.map((trip, index) => (
              <li key={trip.id}>
                <TripCard trip={trip} priority={index === 0} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={MapIcon}
            illustration="gato-chapeu-mala"
            eyebrow="Nenhuma viagem ainda"
            headingLevel="h3"
            title="Seu arquivo de viagens está em branco"
            description={
              <p>
                Aqui ficarão todas as suas viagens, com fotografia de capa, destino e datas, em
                ordem de partida. Comece pela primeira.
              </p>
            }
            action={<NewTripLink />}
          />
        )}
      </section>

      {status === 'ready' && trips.length === 0 ? (
        <section aria-labelledby="trips-preview-title" className="mt-16">
          <SectionHeading
            id="trips-preview-title"
            eyebrow="Pré-visualização"
            title="Uma viagem de exemplo"
          />
          <div className="mt-6">
            <ExamplePreviewCard />
          </div>
        </section>
      ) : null}
    </PageContainer>
  )
}
