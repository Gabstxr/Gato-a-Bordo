import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatInstant } from '@/lib/dates'

import type { ActionResult, PendingInvite } from './members-api'
import { ROLE_LABELS } from './roles'
import { useConfirmAction } from './use-confirm-action'

type PendingInvitesProps = {
  invites: readonly PendingInvite[]
  onRevoke: (inviteId: string) => Promise<ActionResult>
  /** Para onde levar o foco se o botão que abriu o diálogo sair da página. */
  returnFocusTo?: () => HTMLElement | null
}

/** Convites ainda não usados, com a opção de revogar. Nunca mostra o link (não é recuperável). */
export function PendingInvites({ invites, onRevoke, returnFocusTo }: PendingInvitesProps) {
  const action = useConfirmAction<PendingInvite>((invite) => onRevoke(invite.id))
  const target = action.target

  return (
    <>
      <ul className="border-t border-foreground/15">
        {invites.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-col gap-3 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <Badge variant="secondary">{ROLE_LABELS[invite.role]}</Badge>
              <p className="mt-2 text-sm text-muted-foreground">
                Criado em {formatInstant(invite.createdAt)} · expira em{' '}
                {formatInstant(invite.expiresAt)}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              aria-label={`Revogar convite de ${ROLE_LABELS[invite.role]} criado em ${formatInstant(invite.createdAt)}`}
              onClick={() => {
                action.open(invite)
              }}
            >
              Revogar
            </Button>
          </li>
        ))}
      </ul>

      {target ? (
        <ConfirmDialog
          title="Revogar este convite?"
          description={
            <p>
              O link deixa de funcionar na hora, mesmo que ainda não tenha sido usado. Você pode
              gerar outro quando quiser.
            </p>
          }
          confirmLabel="Revogar convite"
          destructive
          {...(returnFocusTo ? { returnFocusTo } : {})}
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}
    </>
  )
}
