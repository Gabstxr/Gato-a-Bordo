import { useRef } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import type {
  FinanceFailure,
  MemberView,
  SettlementView,
} from '@/features/finance/data/finance-api'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import { formatCents } from '@/lib/money'
import { formatLongDay, parseDateOnly } from '@/lib/dates'

import { paymentSentence, paymentText, personParty } from './people'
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
        <p className="mt-4 border-t border-foreground/15 pt-4 text-[0.9375rem] text-muted-foreground">
          Nenhum pagamento registrado ainda.
        </p>
      ) : (
        <ul aria-label="Pagamentos registrados" className="mt-4 border-t border-foreground/15">
          {settlements.map((settlement) => {
            const from = personParty(members, settlement.fromUserId, meId)
            const to = personParty(members, settlement.toUserId, meId)
            const amount = formatCents(settlement.amountCents, currency)
            const sentence = paymentSentence(from, to, 'done')
            // Depois de confirmado, só owner/editor apagam (decisão do banco).
            const canDelete = canEdit
            return (
              <li
                key={settlement.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border py-4"
              >
                <div className="min-w-0">
                  <p className="font-serif text-lg leading-snug break-words">
                    {sentence.lead} <strong className="font-medium">{amount}</strong>{' '}
                    {sentence.tail}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {dateLabel(settlement.paidAt)}
                    {settlement.note ? ` · ${settlement.note}` : ''}
                  </p>
                </div>
                {canDelete ? (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Apagar pagamento: ${paymentText(from, to, amount, 'done')}`}
                    onClick={() => {
                      action.open(settlement)
                    }}
                  >
                    Apagar
                  </Button>
                ) : null}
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
