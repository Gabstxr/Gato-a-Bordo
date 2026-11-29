import { ArrowLeft } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/use-auth'
import { TripForm, type TripFormSubmitResult } from '@/features/trips/trip-form'
import type { TripFormValues } from '@/features/trips/trip-form-schema'
import type { CoverChoice } from '@/features/trips/types'
import {
  coverRejectedMessage,
  CREATE_TRIP_MESSAGES,
  createTrip,
  type CreateTripFailure,
} from '@/features/trips/trips-api'
import { notifyTripsChanged } from '@/features/trips/trips-events'
import { useDocumentTitle } from '@/hooks/use-document-title'

const CREATE_ERRORS: Record<CreateTripFailure, string> = {
  network:
    'Sem conexão com o servidor. Confira sua internet. Se a viagem já está em Viagens, ela foi salva.',
  server: 'Não conseguimos salvar a viagem. Tente de novo.',
}

/** Rota protegida: só renderiza com sessão (ver `RequireAuth`). */
export function NewTripPage() {
  useDocumentTitle('Nova viagem')
  const auth = useAuth()
  const navigate = useNavigate()
  const client = auth.status === 'signed-in' ? auth.client : null
  // Um id por tentativa de criação, reenviado em toda nova tentativa: um reenvio depois de
  // timeout não duplica a viagem (ver `createTrip`).
  const [tripId] = useState(() => crypto.randomUUID())

  const handleSubmit = useCallback(
    async (values: TripFormValues, cover: CoverChoice | null): Promise<TripFormSubmitResult> => {
      if (!client) {
        return { ok: false, message: 'Sua sessão terminou. Entre de novo para criar a viagem.' }
      }
      const result = await createTrip(client, tripId, values, cover)
      if (!result.ok) {
        if (result.reason === 'cover_rejected') {
          return {
            ok: false,
            field: 'cover',
            message: coverRejectedMessage(result.cover, 'A viagem não foi criada.'),
          }
        }
        const message = result.code
          ? CREATE_TRIP_MESSAGES[result.code]
          : CREATE_ERRORS[result.reason]
        return { ok: false, message }
      }
      notifyTripsChanged()
      await navigate(`/viagens/${result.tripId}`, {
        state: result.coverUploadFailed
          ? { coverUploadFailed: true, coverFailure: result.coverFailure ?? 'failed' }
          : null,
      })
      return { ok: true }
    },
    [client, navigate, tripId],
  )

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <Button asChild variant="link" size="inline" className="mt-6 min-h-11 sm:mt-8">
        <Link to="/viagens">
          <ArrowLeft aria-hidden="true" />
          Viagens
        </Link>
      </Button>
      <PageHeader
        className="pt-4 sm:pt-6 lg:pt-8"
        eyebrow="Nova página"
        title="Nova viagem"
        description="O essencial agora; roteiro, lugares e contas vêm depois."
      />
      <div className="max-w-2xl">
        <TripForm onSubmit={handleSubmit} />
      </div>
    </PageContainer>
  )
}
