import { ArrowRight, ArrowUpRight, Compass } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { CoverImage } from '@/components/cover-image'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { PageContainer } from '@/components/layout/page-container'
import { SectionHeading } from '@/components/section-heading'
import { Button } from '@/components/ui/button'
import { EXAMPLE_TRIP_ID } from '@/features/trips/example-trip'
import { ExamplePreviewCard } from '@/features/trips/example-preview-card'
import { getNextTrip } from '@/features/trips/get-next-trip'
import { TripCard } from '@/features/trips/trip-card'
import { TripCardSkeleton } from '@/features/trips/trip-card-skeleton'
import { notebookNumber, TRIP_NOTEBOOKS } from '@/features/trips/trip-modules'
import { useTrips } from '@/features/trips/use-trips'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { formatLongDay, getGreeting, toDateOnly } from '@/lib/dates'

export function HomePage() {
  useDocumentTitle('Início')
  // Hora local fixada na montagem: a saudação não oscila entre re-renders.
  const [now] = useState(() => new Date())

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <section aria-labelledby="home-title" className="pt-8 sm:pt-12 lg:pt-16">
        <p className="eyebrow">{formatLongDay(now)}</p>
        <h1
          id="home-title"
          className="mt-3 text-[3.25rem] leading-[0.95] font-light sm:text-7xl lg:text-[5.5rem]"
        >
          {getGreeting(now)}.
        </h1>
        <p className="mt-5 max-w-xl font-serif text-xl leading-snug text-muted-foreground italic sm:text-2xl">
          Seu caderno de viagens está pronto para receber a primeira página.
        </p>

        <figure className="-mx-5 mt-8 sm:mx-0 sm:mt-10">
          <CoverImage
            alt=""
            ratio="4/5"
            priority
            placeholderLabel="Espaço para a sua fotografia"
            className="max-h-[32rem] w-full sm:aspect-[21/9] sm:rounded-xl"
          />
          <figcaption className="mt-3 flex items-baseline gap-3 px-5 text-xs text-muted-foreground sm:px-0">
            <span aria-hidden="true" className="h-px w-8 translate-y-[-0.2rem] bg-foreground/30" />
            As capas das suas viagens aparecem aqui, em tamanho grande.
          </figcaption>
        </figure>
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
        <ol className="mt-6 divide-y divide-border border-b border-border">
          {TRIP_NOTEBOOKS.map((module) => {
            const Icon = module.icon
            return (
              <li key={module.slug}>
                <Link
                  to={`/viagens/${EXAMPLE_TRIP_ID}/${module.path}`}
                  className="group grid grid-cols-[2.25rem_1fr_auto] items-start gap-x-4 rounded-sm py-5 sm:grid-cols-[3.5rem_1fr_auto] sm:py-6"
                >
                  <span
                    aria-hidden="true"
                    className="font-serif text-2xl leading-none font-light text-terracotta sm:text-[2rem]"
                  >
                    {notebookNumber(module.slug)}
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-serif text-xl leading-tight sm:text-2xl">
                      {module.label}
                      <Icon
                        aria-hidden="true"
                        className="size-4 text-muted-foreground"
                        strokeWidth={1.5}
                      />
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                      {module.description}
                    </span>
                  </span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="mt-1 size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    strokeWidth={1.5}
                  />
                </Link>
              </li>
            )
          })}
        </ol>
      </section>

      <section aria-labelledby="preview-title" className="mt-16 sm:mt-20">
        <SectionHeading
          id="preview-title"
          number="03"
          eyebrow="Pré-visualização"
          title="Antes da primeira viagem"
        />
        <div className="mt-6">
          <ExamplePreviewCard />
        </div>
      </section>
    </PageContainer>
  )
}

function NextTripSection({ today }: { today: string }) {
  const { trips, status, retry } = useTrips()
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
        ) : status === 'error' ? (
          <ErrorState title="Não foi possível carregar suas viagens" onRetry={retry} />
        ) : nextTrip ? (
          <div className="max-w-md">
            <TripCard trip={nextTrip} priority />
          </div>
        ) : (
          <EmptyState
            icon={Compass}
            headingLevel="h3"
            title="Nenhuma viagem marcada por enquanto"
            description={
              <p>
                Quando houver uma viagem, ela aparece aqui com capa, datas e duração. A criação de
                viagens chega numa próxima versão do Tripbook.
              </p>
            }
            action={
              <Button asChild>
                <Link to="/viagens">
                  Ir para Viagens
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            }
          />
        )}
      </div>
    </section>
  )
}
