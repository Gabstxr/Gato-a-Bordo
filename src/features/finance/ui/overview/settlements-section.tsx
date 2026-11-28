import { ArrowRight, Check, CircleCheck } from 'lucide-react'
import { useRef } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import type {
  FinanceFailure,
  MemberView,
  SettlementView,
} from '@/features/finance/data/finance-api'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import { formatCents } from '@/lib/money'
import { formatLongDay, parseDateOnly } from '@/lib/dates'

import { DeletePaymentButton } from './delete-payment-button'
import { paymentText, personParty } from './people'
import { useFinanceConfirm } from './use-finance-confirm'

/** Id da seção, usado para levar o foco para cá depois que um pagamento é confirmado. */
export const SETTLEMENTS_SECTION_ID = 'finance-settlements'

type SettlementsSectionProps = {
  /** Só os confirmados; os pendentes ficam em "Aguardando confirmação". */
  settlements: readonly SettlementView[]
  members: readonly MemberView[]
  meId: string
  currency: string
  /** owner/editor */
  canEdit: boolean
  onDelete: (settlementId: string) => Promise<{ ok: true } | FinanceFailure>
}

function dateLabel(paidAt: string): string {
  const date = parseDateOnly(paidAt)
  return date ? formatLongDay(date) : paidAt
}

/** Pagamentos confirmados; só quem edita (owner/editor) apaga. Pendentes têm seção própria. */
export function SettlementsSection({
  settlements,
  members,
  meId,
  currency,
  canEdit,
  onDelete,
}: SettlementsSectionProps) {
  const action = useFinanceConfirm<SettlementView>((settlement) => onDelete(settlement.id))
  const listRef = useRef<HTMLElement>(null)
  const focusSection = () => listRef.current
  useFocusOnShrink(settlements.length, focusSection)
  const target = action.target

  return (
    <section
      ref={listRef}
      id={SETTLEMENTS_SECTION_ID}
      tabIndex={-1}
      aria-labelledby="finance-settlements-title"
      className="outline-none"
    >
      <h3 id="finance-settlements-title" className="text-2xl leading-tight font-normal">
        Pagamentos registrados
      </h3>

      {settlements.length === 0 ? (
        <p className="mt-3 text-[0.9375rem] text-muted-foreground">
          Nenhum pagamento registrado ainda.
        </p>
      ) : (
        <ul aria-label="Pagamentos registrados" className="mt-3 max-w-3xl divide-y divide-border">
          {settlements.map((settlement) => {
            const from = personParty(members, settlement.fromUserId, meId)
            const to = personParty(members, settlement.toUserId, meId)
            const amount = formatCents(settlement.amountCents, currency)
            const text = paymentText(from, to, amount, 'done')
            // Depois de confirmado, só owner/editor apagam (decisão do banco).
            const canDelete = canEdit
            return (
              <li
                key={settlement.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 py-3"
              >
                <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-primary-ink" />
                <p className="sr-only">{text}</p>
                <div className="min-w-0">
                  <p
                    aria-hidden="true"
                    className="flex min-w-0 items-center gap-1.5 text-[0.9375rem]"
                  >
                    <span title={from.name} className="truncate font-medium">
                      {from.name}
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                    <span title={to.name} className="truncate font-medium">
                      {to.name}
                    </span>
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                    <time dateTime={settlement.paidAt}>{dateLabel(settlement.paidAt)}</time>
                    {settlement.note ? ` · ${settlement.note}` : ''}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p aria-hidden="true" className="font-serif text-xl leading-none tabular-nums">
                    {amount}
                  </p>
                  <Badge>
                    <Check aria-hidden="true" />
                    Confirmado
                  </Badge>
                </div>
                {canDelete ? (
                  <DeletePaymentButton
                    label={`Apagar pagamento: ${text}`}
                    onClick={() => {
                      action.open(settlement)
                    }}
                  />
                ) : (
                  <span aria-hidden="true" className="size-11" />
                )}
              </li>
            )
          })}
        </ul>
      )}

      {target ? (
        <ConfirmDialog
          title="Apagar este pagamento?"
          description={
            <p>
              {paymentText(
                personParty(members, target.fromUserId, meId),
                personParty(members, target.toUserId, meId),
                formatCents(target.amountCents, currency),
                'done',
              )}
              . O pagamento sai dos saldos e o valor volta a ficar em aberto.
            </p>
          }
          confirmLabel="Apagar pagamento"
          destructive
          returnFocusTo={focusSection}
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}
    </section>
  )
}
