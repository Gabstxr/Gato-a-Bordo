import { LogOut } from 'lucide-react'
import { useNavigate } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { notifyTripsChanged } from '@/features/trips/trips-events'
import type { TripbookClient } from '@/lib/supabase'

import { leaveTrip } from './members-api'
import { useConfirmAction } from './use-confirm-action'

type LeaveTripSectionProps = {
  client: TripbookClient
  tripId: string
  userId: string
}

/** Para editor e leitor: sair da viagem. O dono não vê esta seção. */
export function LeaveTripSection({ client, tripId, userId }: LeaveTripSectionProps) {
  const navigate = useNavigate()
  const action = useConfirmAction<true>(async () => {
    const result = await leaveTrip(client, tripId, userId)
    if (result.ok) {
      notifyTripsChanged()
      void navigate('/viagens', { replace: true })
    }
    return result
  })

  return (
    <section aria-labelledby="sair-titulo" className="mt-14 border-t border-foreground/15 pt-6">
      <h3 id="sair-titulo" className="text-2xl font-normal">
        Sair da viagem
      </h3>
      <p className="mt-2 max-w-lg text-[0.9375rem] leading-relaxed text-muted-foreground">
        Você deixa de ver esta viagem. Para voltar, precisará de um novo convite.
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-5"
        onClick={() => {
          action.open(true)
        }}
      >
        <LogOut aria-hidden="true" />
        Sair da viagem
      </Button>

      {action.target ? (
        <ConfirmDialog
          title="Sair desta viagem?"
          description={
            <p>
              Você perde o acesso a esta viagem e ao que há nela. Só volta com um novo convite do
              dono.
            </p>
          }
          confirmLabel="Sair da viagem"
          destructive
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}
    </section>
  )
}
