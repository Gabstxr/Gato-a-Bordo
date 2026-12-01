import { ArrowLeft, ChevronLeft, Eye, MapPin, MapPinned } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router'

import { CoverImage } from '@/components/cover-image'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { LuggageTag } from '@/components/luggage-tag'
import { PageContainer } from '@/components/layout/page-container'
import { PhotoFrame } from '@/components/photo-frame'
import { Button } from '@/components/ui/button'
import { Illustration } from '@/components/illustration'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { ThemeToggle } from '@/features/theme/theme-toggle'
import { NotebookNav } from '@/features/trips/notebook-nav'
import type { TripOutletContext } from '@/features/trips/trip-outlet-context'
import { COVER_FAILURE_MESSAGES, type CoverFailureCode } from '@/features/trips/trips-api'
import { RealtimeIndicator } from '@/features/trips/realtime/realtime-indicator'
import { useTripRealtime } from '@/features/trips/realtime/use-trip-realtime'
import { useTrip } from '@/features/trips/use-trip'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { formatDateRange, formatDuration, tripDurationDays } from '@/lib/dates'

export function TripLayout() {
  const { tripId } = useParams()
  const result = useTrip(tripId)
  // Uma assinatura por viagem aberta; o exemplo e ids inválidos não assinam.
  const realtimeStatus = useTripRealtime(
    result.status === 'ready' && !result.isExample ? result.trip.id : undefined,
  )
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
  // Foto e título grande só na Visão geral; nas outras abas, uma linha compacta.
  const isOverview = location.pathname.replace(/\/+$/, '') === `/viagens/${tripId ?? ''}`
  const meta = (
    <>
      {dateRange ? <LuggageTag>{dateRange}</LuggageTag> : null}
      {days ? (
        <span className="font-mono text-xs text-muted-foreground">{formatDuration(days)}</span>
      ) : null}
      <RealtimeIndicator status={realtimeStatus} />
    </>
  )

  return (
    <article>
      {isExample ? (
        <div
          role="note"
          className="border-b border-terracotta-deco/50 bg-terracotta-soft text-secondary-foreground"
        >
          <PageContainer className="flex items-center gap-3 py-3 text-sm">
            <Eye aria-hidden="true" className="size-4 shrink-0 text-terracotta" />
            <p>
              <strong className="font-medium">Pré-visualização de layout</strong> · veja como fica
              cada parte da viagem
            </p>
          </PageContainer>
        </div>
      ) : null}

      {/* Barra fixa: cadernos (landmark próprio) e, ao lado, a troca de tema. */}
      <div
        data-notebook-bar
        className="sticky top-14 z-20 border-b border-border bg-background/95 backdrop-blur-md lg:top-0"
      >
        <PageContainer className="flex items-center gap-2 py-2">
          <nav aria-label="Cadernos da viagem" className="min-w-0 flex-1">
            <NotebookNav />
          </nav>
          <ThemeToggle className="size-11 shrink-0" />
        </PageContainer>
      </div>

      {coverUploadFailed && !isExample ? (
        <PageContainer className="pt-4 lg:pt-6">
          <FormAlert tone="warning">
            <strong className="font-medium">A viagem foi criada, mas a foto de capa não.</strong>{' '}
            {COVER_FAILURE_MESSAGES[coverFailure]}
          </FormAlert>
        </PageContainer>
      ) : null}

      <header className="mx-auto w-full max-w-7xl px-5 pt-3 sm:px-8 lg:px-12 lg:pt-8">
        {/* Trilha "‹ Viagens"; fora da Visão geral ganha "/ <viagem>" como título da página. */}
        <div className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <Link
            to="/viagens"
            className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
            Viagens
          </Link>
          {isOverview ? null : (
            <>
              <span aria-hidden="true">/</span>
              <h1 className="min-w-0 truncate px-1 font-sans text-sm font-medium text-foreground">
                {trip.title}
              </h1>
              <RealtimeIndicator status={realtimeStatus} />
            </>
          )}
        </div>

        {isOverview ? (
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-14">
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
              <h1 className="mt-3 text-[2.25rem] leading-[1.05] font-normal sm:text-5xl lg:text-[3.25rem]">
                {trip.title}
              </h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">{meta}</div>
            </div>
          </div>
        ) : null}
      </header>

      <PageContainer
        className={isOverview ? 'pt-10 pb-16 lg:pt-14 lg:pb-24' : 'pt-4 pb-16 lg:pt-6 lg:pb-24'}
      >
        {/* A aba nova entra subindo de leve (subrotas da mesma aba não repetem a animação). */}
        <div key={location.pathname.split('/')[3] ?? ''} className="animate-fade-up">
          <Outlet context={context} />
        </div>
      </PageContainer>
    </article>
  )
}

function TripError({ onRetry }: { onRetry: () => void }) {
  useDocumentTitle('Erro ao carregar viagem')

  return (
    <PageContainer className="py-12">
      <h1 className="sr-only">Erro ao carregar viagem</h1>
      <ErrorState title="Não conseguimos carregar esta viagem" onRetry={onRetry} />
    </PageContainer>
  )
}

function TripLoading() {
  useDocumentTitle('Carregando viagem')

  return (
    <div aria-busy="true">
      <span className="sr-only">Carregando viagem…</span>
      <div className="mx-auto max-w-7xl px-5 pt-6 sm:px-8 lg:px-12 lg:pt-10">
        <Skeleton className="flex aspect-[4/3] max-w-xl items-center justify-center rounded-xs">
          <Illustration name="gato-janela-aviao" className="w-1/3 text-muted-foreground" />
        </Skeleton>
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
      <h1 className="mt-3 text-[2.5rem] leading-[1.05] sm:text-[3.25rem]">Viagem não encontrada</h1>
      <EmptyState
        className="mt-8"
        icon={MapPinned}
        headingLevel="h2"
        title="Esta página não está no seu caderno"
        description={<p>Esta viagem não existe ou não foi compartilhada com você.</p>}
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
