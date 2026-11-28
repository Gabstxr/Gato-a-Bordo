import { Clock } from 'lucide-react'
import { useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormAlert } from '@/components/form-alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type {
  FinanceFailure,
  MemberView,
  SettlementView,
} from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import { formatLongDay, parseDateOnly } from '@/lib/dates'
import { formatCents } from '@/lib/money'

import { DeletePaymentButton } from './delete-payment-button'
import { memberName, paymentSentence, paymentText, personParty } from './people'
import { useFinanceConfirm } from './use-finance-confirm'

/** Id do elemento que recebe o foco quando a lista de pendentes encolhe (ver `TripFinance`). */
export const PENDING_SECTION_ID = 'finance-pending'

type PendingSettlementsSectionProps = {
  pending: readonly SettlementView[]
  members: readonly MemberView[]
  meId: string
  currency: string
  /** O owner confirma por quem já saiu da viagem. */
  isOwner: boolean
  /** owner/editor: podem apagar qualquer pagamento. */
  canEdit: boolean
  onConfirm: (settlementId: string) => Promise<{ ok: true } | FinanceFailure>
  /** "Não recebi" (e apagar um registro errado): apaga o acerto. */
  onDelete: (settlementId: string) => Promise<{ ok: true } | FinanceFailure>
}

function dateLabel(paidAt: string): string {
  const date = parseDateOnly(paidAt)
  return date ? formatLongDay(date) : paidAt
}

/**
 * Pagamentos que o pagador registrou e o recebedor ainda não confirmou. Não contam nos saldos.
 * O recebedor (ou o owner, se o recebedor saiu da viagem) confirma ou diz "Não recebi".
 */
export function PendingSettlementsSection({
  pending,
  members,
  meId,
  currency,
  isOwner,
  canEdit,
  onConfirm,
  onDelete,
}: PendingSettlementsSectionProps) {
  const action = useFinanceConfirm<SettlementView>((settlement) => onDelete(settlement.id))
  const inFlight = useRef(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  // Confirmados nesta sessão que ainda aguardam a recarga: evita um segundo clique.
  const [confirmedIds, setConfirmedIds] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<{ id: string; message: string } | null>(null)
  const target = action.target

  function canResolve(settlement: SettlementView): boolean {
    if (settlement.toUserId === meId) return true
    const recipientLeft = !members.some((member) => member.userId === settlement.toUserId)
    return isOwner && recipientLeft
  }

  async function confirm(settlement: SettlementView) {
    if (inFlight.current) return
    inFlight.current = true
    setBusyId(settlement.id)
    setError(null)
    try {
      const result = await onConfirm(settlement.id)
      if (result.ok) {
        setConfirmedIds((current) => new Set(current).add(settlement.id))
      } else {
        setError({ id: settlement.id, message: financeErrorMessage(result.reason, result.code) })
      }
    } finally {
      inFlight.current = false
      setBusyId(null)
    }
  }

  const returnFocus = () => document.getElementById(PENDING_SECTION_ID)

  return (
    <section
      id={PENDING_SECTION_ID}
      tabIndex={-1}
      aria-labelledby="finance-pending-title"
      className="outline-none"
    >
      <h3 id="finance-pending-title" className="text-2xl leading-tight font-normal">
        Aguardando confirmação
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Só entram nos saldos quando quem recebeu confirma.
      </p>

      <ul
        aria-label="Pagamentos aguardando confirmação"
        className="mt-3 max-w-3xl divide-y divide-border"
      >
        {pending.map((settlement) => {
          const from = personParty(members, settlement.fromUserId, meId)
          const to = personParty(members, settlement.toUserId, meId)
          const amount = formatCents(settlement.amountCents, currency)
          const sentence = paymentSentence(from, to, 'done')
          const context = paymentText(from, to, amount, 'done')
          const resolver = canResolve(settlement)
          const recipientLeft = !members.some((member) => member.userId === settlement.toUserId)
          const canDelete = canEdit || settlement.createdBy === meId
          const busy = busyId === settlement.id
          const confirmed = confirmedIds.has(settlement.id)
          const itemError = error?.id === settlement.id ? error.message : null
          return (
            <li key={settlement.id} className="py-4 first:pt-1">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-terracotta" />
                  <div className="min-w-0">
                    <Badge variant="earth">
                      <Clock aria-hidden="true" />
                      Pendente
                    </Badge>
                    <p className="mt-2 text-[0.9375rem] leading-snug break-words">
                      {sentence.lead}{' '}
                      <strong className="font-serif text-xl font-normal">{amount}</strong>{' '}
                      {sentence.tail}
                    </p>
                    <p className="font-mono text-xs text-muted-foreground">
                      <time dateTime={settlement.paidAt}>{dateLabel(settlement.paidAt)}</time>
                      {settlement.note ? ` · ${settlement.note}` : ''}
                    </p>
                  </div>
                </div>

                {confirmed ? (
                  <p className="text-sm text-muted-foreground">Confirmado, atualizando…</p>
                ) : resolver ? (
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      aria-label={`Confirmar recebimento: ${context}`}
                      aria-disabled={busy}
                      className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                      onClick={() => {
                        void confirm(settlement)
                      }}
                    >
                      {busy ? 'Confirmando…' : 'Confirmar recebimento'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Não recebi: ${context}`}
                      aria-disabled={busy}
                      className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                      onClick={() => {
                        if (!busy) action.open(settlement)
                      }}
                    >
                      Não recebi
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <p className="text-sm text-muted-foreground">
                      {recipientLeft
                        ? 'aguardando o dono da viagem'
                        : `aguardando ${memberName(members, settlement.toUserId)}`}
                    </p>
                    {canDelete ? (
                      <DeletePaymentButton
                        label={`Apagar pagamento: ${context}`}
                        onClick={() => {
                          action.open(settlement)
                        }}
                      />
                    ) : null}
                  </div>
                )}
              </div>
              {itemError ? <FormAlert className="mt-3">{itemError}</FormAlert> : null}
            </li>
          )
        })}
      </ul>

      {target ? (
        <ConfirmDialog
          title={
            target.toUserId === meId ? 'Você não recebeu este pagamento?' : 'Apagar este pagamento?'
          }
          description={
            target.toUserId === meId ? (
              <p>
                {paymentText(
                  personParty(members, target.fromUserId, meId),
                  personParty(members, target.toUserId, meId),
                  formatCents(target.amountCents, currency),
                  'done',
                )}
                . O registro será apagado. Se o pagamento foi feito, quem pagou registra de novo.
              </p>
            ) : (
              <p>
                {paymentText(
                  personParty(members, target.fromUserId, meId),
                  personParty(members, target.toUserId, meId),
                  formatCents(target.amountCents, currency),
                  'done',
                )}
                . O registro será apagado. Os saldos não mudam: ele ainda não contava.
              </p>
            )
          }
          confirmLabel="Apagar registro"
          destructive
          returnFocusTo={returnFocus}
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}
    </section>
  )
}
