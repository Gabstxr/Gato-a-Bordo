import { CalendarDays, MapPin } from 'lucide-react'

import { FormAlert } from '@/components/form-alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDateRange } from '@/lib/dates'

import type { InvitePreview } from './members-api'
import { ROLE_HINTS, ROLE_LABELS, isAssignableRole } from './roles'

type InvitePreviewCardProps = {
  invite: InvitePreview
  trip: NonNullable<InvitePreview['trip']>
  submitting: boolean
  error: string | null
  onAccept: () => void
}

/** Cartão editorial do convite válido: a viagem, quem convidou e o papel oferecido. */
export function InvitePreviewCard({
  invite,
  trip,
  submitting,
  error,
  onAccept,
}: InvitePreviewCardProps) {
  const dates = formatDateRange(trip.startDate, trip.endDate)

  return (
    <Card className="max-w-xl p-6 sm:p-8">
      <p className="flex items-center gap-1.5 text-[0.6875rem] font-medium tracking-[0.18em] text-muted-foreground uppercase">
        <MapPin aria-hidden="true" className="size-3.5" />
        {trip.destination}
      </p>
      <h2 className="mt-3 text-[2rem] leading-tight font-light break-words sm:text-[2.5rem]">
        {trip.title}
      </h2>
      {dates ? (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarDays aria-hidden="true" className="size-4" />
          {dates}
        </p>
      ) : null}

      <dl className="mt-6 border-t border-foreground/15">
        <div className="border-b border-border py-3.5">
          <dt className="text-xs text-muted-foreground">Convidado por</dt>
          <dd className="mt-1 font-serif text-lg">{invite.invitedByName ?? 'Alguém do grupo'}</dd>
        </div>
        <div className="border-b border-border py-3.5">
          <dt className="text-xs text-muted-foreground">Seu papel na viagem</dt>
          <dd className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge variant="default">{ROLE_LABELS[invite.role]}</Badge>
            {isAssignableRole(invite.role) ? (
              <span className="text-sm text-muted-foreground">{ROLE_HINTS[invite.role]}</span>
            ) : null}
          </dd>
        </div>
      </dl>

      {error ? <FormAlert className="mt-6">{error}</FormAlert> : null}

      <Button
        type="button"
        size="lg"
        disabled={submitting}
        onClick={onAccept}
        className="mt-6 w-full sm:w-auto"
      >
        {submitting ? 'Entrando…' : 'Entrar na viagem'}
      </Button>
    </Card>
  )
}
