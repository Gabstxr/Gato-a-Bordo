import { ArrowLeft, CalendarDays, Eye, MapPin, MapPinned } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router'

import { CoverImage } from '@/components/cover-image'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { PageContainer } from '@/components/layout/page-container'
import { PhotoFrame } from '@/components/photo-frame'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { TRIP_MODULES } from '@/features/trips/trip-modules'
import type { TripOutletContext } from '@/features/trips/trip-outlet-context'
import { COVER_FAILURE_MESSAGES, type CoverFailureCode } from '@/features/trips/trips-api'
import { useTrip } from '@/features/trips/use-trip'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { useKeepInViewOnNavigate } from '@/hooks/use-keep-in-view-on-navigate'
import { formatDateRange, formatDuration, tripDurationDays } from '@/lib/dates'
import { cn } from '@/lib/utils'

export function TripLayout() {
  const { tripId } = useParams()
  const result = useTrip(tripId)
  const location = useLocation()
  const navigate = useNavigate()
  // O aviso de capa chega uma vez pelo state da navegação; guardamos para qual viagem ele vale.
  const [coverNoticeTripId] = useState(() =>
    hasCoverUploadFailed(location.state) ? tripId : undefined,
  )
  const coverUploadFailed = coverNoticeTripId !== undefined && coverNoticeTripId === tripId
  const [coverFailure] = useState(() => coverFailureFromState(location.state))

  // Limpa o state para o aviso não voltar ao recarregar ou navegar pelo histórico.
  useEffect(() => {
    if (!hasCoverUploadFailed(location.state)) return
    void navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: null,
      preventScrollReset: true,
    })
  }, [location, navigate])
  const tabsAnchorRef = useRef<HTMLDivElement>(null)
  const tabsRef = useRef<HTMLElement>(null)
  useKeepInViewOnNavigate(tabsAnchorRef, tabsRef)

  if (result.status === 'loading') return <TripLoading />
  if (result.status === 'error') {
    return <TripError onRetry={result.retry} />
  }
  if (result.status === 'not-found') return <TripNotFound />
  if (result.status === 'unavailable') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <BackendNotConfigured />
      </PageContainer>
    )
  }

  const { trip, isExample } = result
  const days = tripDurationDays(trip.startDate, trip.endDate)
  const dateRange = formatDateRange(trip.startDate, trip.endDate)
  const context: TripOutletContext = { trip, isExample }

  return (
    <article>
      {isExample ? (
        <div
          role="note"
          className="border-b border-clay/60 bg-terracotta-soft text-secondary-foreground"
        >
          <PageContainer className="flex items-center gap-3 py-3 text-sm">
            <Eye aria-hidden="true" className="size-4 shrink-0 text-terracotta" />
            <p>
              <strong className="font-medium">Pré-visualização de layout</strong> · dados de
              exemplo, não é uma viagem sua
            </p>
          </PageContainer>
        </div>
      ) : null}

      {coverUploadFailed && !isExample ? (
        <PageContainer className="pt-4 lg:pt-6">
          <FormAlert tone="warning">
            <strong className="font-medium">A viagem foi criada, mas a foto de capa não.</strong>{' '}
            {COVER_FAILURE_MESSAGES[coverFailure]}
          </FormAlert>
        </PageContainer>
      ) : null}

      <header className="mx-auto w-full max-w-5xl px-5 pt-3 sm:px-8 lg:px-12 lg:pt-8">
        <Button asChild size="sm" variant="secondary" className="h-11">
          <Link to="/viagens">
            <ArrowLeft aria-hidden="true" />
            Viagens
          </Link>
        </Button>

        <div className="mt-9 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-14">
          <PhotoFrame featured tilt="right" className="mx-auto w-full max-w-xl lg:mx-0">
            <CoverImage
              src={trip.cover?.url}
              credit={trip.cover?.kind === 'unsplash' ? trip.cover.credit : undefined}
              creditPosition="top-right"
              alt=""
              ratio="4/3"
              priority
              className="rounded-xs"
            />
          </PhotoFrame>

          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="size-3.5" />
              {trip.destination}
            </p>
            <h1 className="mt-3 text-[2.5rem] leading-[1.02] font-normal sm:text-5xl lg:text-[3.5rem]">
              {trip.title}
            </h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] text-muted-foreground">
              {dateRange ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays aria-hidden="true" className="size-4" />
                  {dateRange}
                </span>
              ) : null}
              {days ? (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-1 rounded-full bg-muted-foreground" />
                  {formatDuration(days)}
                </span>
              ) : null}
            </p>
          </div>
        </div>
      </header>

      <div ref={tabsAnchorRef} aria-hidden="true" />
      <nav
        ref={tabsRef}
        aria-label="Cadernos da viagem"
        className="sticky top-14 z-20 border-b border-border bg-background/95 backdrop-blur-md lg:top-0"
      >
        <PageContainer className="px-0 sm:px-8 lg:px-12">
          <ul className="flex snap-x scroll-px-5 [scrollbar-width:none] gap-6 overflow-x-auto px-5 sm:scroll-px-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
            {TRIP_MODULES.map((module) => (
              <li key={module.slug} className="shrink-0 snap-start">
                <NavLink
                  to={module.path}
                  end={module.path === ''}
                  preventScrollReset
                  className={({ isActive }) =>
                    cn(
                      '-mb-px inline-flex min-h-12 items-center border-b-2 text-sm whitespace-nowrap transition-colors',
                      isActive
                        ? 'border-primary font-medium text-primary'
                        : 'border-transparent text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  {module.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </PageContainer>
      </nav>

      <PageContainer className="pt-10 pb-16 lg:pt-14 lg:pb-24">
        <Outlet context={context} />
      </PageContainer>
    </article>
  )
}

function TripError({ onRetry }: { onRetry: () => void }) {
  useDocumentTitle('Erro ao carregar viagem')

  return (
    <PageContainer className="py-12">
      <ErrorState title="Não foi possível carregar esta viagem" onRetry={onRetry} />
    </PageContainer>
  )
}

function TripLoading() {
  useDocumentTitle('Carregando viagem')

  return (
    <div aria-busy="true">
      <span className="sr-only">Carregando viagem…</span>
      <div className="mx-auto max-w-5xl px-5 pt-6 sm:px-8 lg:px-12 lg:pt-10">
        <Skeleton className="aspect-[4/3] max-w-xl rounded-xs" />
      </div>
      <PageContainer className="pt-8">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="mt-3 h-4 w-1/2" />
      </PageContainer>
    </div>
  )
}

function TripNotFound() {
  useDocumentTitle('Viagem não encontrada')

  return (
    <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
      <p className="eyebrow">Viagens</p>
      <h1 className="mt-3 text-[2.75rem] leading-[1.02] font-light sm:text-6xl">
        Viagem não encontrada
      </h1>
      <EmptyState
        className="mt-8"
        icon={MapPinned}
        headingLevel="h2"
        title="Esta página não está no seu caderno"
        description={
          <p>
            O endereço pode estar incompleto, ou esta viagem não existe ou não foi compartilhada com
            você.
          </p>
        }
        action={
          <Button asChild variant="outline">
            <Link to="/viagens">
              <ArrowLeft aria-hidden="true" />
              Voltar para Viagens
            </Link>
          </Button>
        }
      />
    </PageContainer>
  )
}

function coverFailureFromState(state: unknown): CoverFailureCode {
  if (typeof state === 'object' && state !== null && 'coverFailure' in state) {
    const value = state.coverFailure
    if (value === 'invalid_image' || value === 'too_many_cover_uploads') return value
  }
  return 'failed'
}

/** Aviso deixado pela página de nova viagem quando o envio da capa falhou. */
function hasCoverUploadFailed(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'coverUploadFailed' in state &&
    state.coverUploadFailed === true
  )
}
