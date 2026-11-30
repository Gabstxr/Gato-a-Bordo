import { ArrowLeft } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { Link, useNavigate } from 'react-router'

import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/use-auth'
import { DeleteTripSection } from '@/features/trips/delete-trip-section'
import { TripForm, type TripFormSubmitResult } from '@/features/trips/trip-form'
import {
  TRIP_CURRENCIES,
  type TripFormInput,
  type TripFormValues,
} from '@/features/trips/trip-form-schema'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import {
  coverRejectedMessage,
  deleteTrip,
  UPDATE_TRIP_MESSAGES,
  updateTrip,
  type CoverChange,
  type CoverFailureCode,
} from '@/features/trips/trips-api'
import { notifyTripsChanged } from '@/features/trips/trips-events'
import type { CoverChoice, Trip } from '@/features/trips/types'
import { canEditTrip, useMyTripRole } from '@/features/trips/use-my-trip-role'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { centsToInput } from '@/lib/money'
import { SKIP_UNSAVED_GUARD } from '@/lib/skip-unsaved-guard'

const UPDATE_ERRORS = {
  network: 'Sem conexão com o servidor. Confira sua internet e tente de novo.',
  server: 'Não conseguimos salvar a viagem. Tente de novo.',
} as const

/** Upload da capa nova falhou depois de salvar os campos. */
const COVER_NOT_REPLACED: Record<CoverFailureCode, string> = {
  invalid_image:
    'Os dados foram salvos, mas a nova capa não serve (use JPEG, PNG ou WebP). A capa anterior continua.',
  too_many_cover_uploads:
    'Os dados foram salvos, mas esta viagem já recebeu capas demais. Use uma do Unsplash. A capa anterior continua.',
  failed:
    'Os dados foram salvos, mas a nova capa não subiu. A capa anterior continua. Tente de novo.',
}

/** Valores atuais da viagem no formato do formulário (strings). */
function formValuesOf(trip: Trip): TripFormInput {
  return {
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    currency: TRIP_CURRENCIES.find((code) => code === trip.currency) ?? 'BRL',
    budget: trip.budgetCents === null ? '' : centsToInput(trip.budgetCents),
  }
}

function coverChangeOf(cover: CoverChoice | null, removeCover: boolean): CoverChange {
  if (cover) return { kind: 'replace', choice: cover }
  return removeCover ? { kind: 'remove' } : { kind: 'keep' }
}

/** "Editar viagem": dono e editor mudam título, destino, datas, moeda, orçamento e capa. */
export function TripEditPage() {
  const { trip, isExample } = useTripOutlet()
  useDocumentTitle(`Editar ${trip.title}`)
  const auth = useAuth()
  const navigate = useNavigate()
  const role = useMyTripRole(isExample ? null : trip.id)
  const client = auth.status === 'signed-in' ? auth.client : null
  const defaultValues = useMemo(() => formValuesOf(trip), [trip])

  const handleSubmit = useCallback(
    async (
      values: TripFormValues,
      cover: CoverChoice | null,
      removeCover: boolean,
    ): Promise<TripFormSubmitResult> => {
      if (!client) {
        return { ok: false, message: 'Sua sessão terminou. Entre de novo para salvar.' }
      }
      const result = await updateTrip(client, trip, values, coverChangeOf(cover, removeCover))
      if (!result.ok) {
        if (result.reason === 'cover_rejected') {
          return {
            ok: false,
            field: 'cover',
            message: coverRejectedMessage(result.cover, 'Nada foi salvo.'),
          }
        }
        return {
          ok: false,
          message: result.code ? UPDATE_TRIP_MESSAGES[result.code] : UPDATE_ERRORS[result.reason],
        }
      }
      notifyTripsChanged()
      if (result.coverUploadFailed) {
        // Fica na edição: os campos já foram salvos, a capa anterior continua.
        return {
          ok: false,
          field: 'cover',
          message: COVER_NOT_REPLACED[result.coverFailure ?? 'failed'],
        }
      }
      await navigate(`/viagens/${trip.id}`)
      return { ok: true }
    },
    [client, navigate, trip],
  )

  let body
  if (isExample) {
    body = (
      <p className="text-[0.9375rem] text-muted-foreground">
        A viagem de exemplo não pode ser editada. Crie a sua em Viagens.
      </p>
    )
  } else if (role.status === 'loading') {
    body = (
      <div aria-busy="true">
        <span className="sr-only">Carregando…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-6 h-12 w-full" />
        <Skeleton className="mt-6 h-12 w-2/3" />
      </div>
    )
  } else if (role.status === 'error') {
    body = <ErrorState title="Não conseguimos abrir a edição" onRetry={role.retry} />
  } else if (!canEditTrip(role.data)) {
    body = (
      <p className="text-[0.9375rem] text-muted-foreground">
        Só o dono ou um editor muda os dados da viagem.
      </p>
    )
  } else {
    body = (
      <>
        <TripForm
          key={trip.id}
          defaultValues={defaultValues}
          currentCover={trip.cover}
          submitLabel="Salvar mudanças"
          pendingLabel="Salvando…"
          currencyHint="A moeda só muda enquanto não houver despesas nem pagamentos."
          onSubmit={handleSubmit}
        />
        {role.data === 'owner' && client ? (
          <DeleteTripSection
            tripTitle={trip.title}
            onDelete={() => deleteTrip(client, trip.id)}
            onDeleted={() => {
              notifyTripsChanged()
              void navigate('/viagens', { replace: true, state: SKIP_UNSAVED_GUARD })
            }}
          />
        ) : null}
      </>
    )
  }

  return (
    <section aria-labelledby="trip-edit-title" className="max-w-2xl">
      <Button asChild variant="link" size="inline" className="min-h-11">
        <Link to={`/viagens/${trip.id}`}>
          <ArrowLeft aria-hidden="true" />
          Visão geral
        </Link>
      </Button>
      <h2
        id="trip-edit-title"
        className="mt-4 text-[2rem] leading-tight font-normal sm:text-[2.5rem]"
      >
        Editar viagem
      </h2>
      <div className="mt-6">{body}</div>
    </section>
  )
}
