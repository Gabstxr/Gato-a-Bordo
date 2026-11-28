import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { findPendingFor, pendingTotalFor } from '@/features/finance'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import type { FinanceDerived } from '@/features/finance/data/use-trip-finance'
import { formatCents } from '@/lib/money'

import type { BalanceView } from './balances-section'
import {
  memberName,
  paymentSentence,
  paymentText,
  personParty,
  unitParty,
  type PaymentParty,
} from './people'
import { SettlementDialog, type PersonOption, type SettlementDraft } from './settlement-dialog'
import type { SettlementFormValues } from './settlement-schema'

type SuggestionsSectionProps = {
  derived: FinanceDerived
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  meId: string
  currency: string
  view: BalanceView
  /** Datas da viagem (YYYY-MM-DD), para limitar a data do pagamento. */
  tripStartDate: string
  tripEndDate: string
  /** Devolve a mensagem de falha, ou `null` se o pagamento foi gravado. */
  onRegister: (values: SettlementFormValues) => Promise<string | null>
}

type Row = {
  key: string
  from: PaymentParty
  to: PaymentParty
  amountCents: number
  fromIds: readonly string[]
  toIds: readonly string[]
}

type DialogState = { kind: 'suggestion'; row: Row } | { kind: 'free' }

/**
 * "Quem paga quem". Na visão por núcleo a sugestão é entre núcleos; para registrar, o diálogo
 * pede quem, dentro de cada núcleo, pagou e quem recebeu (o banco guarda pagamentos por pessoa).
 */
export function SuggestionsSection({
  derived,
  members,
  households,
  meId,
  currency,
  view,
  tripStartDate,
  tripEndDate,
  onRegister,
}: SuggestionsSectionProps) {
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const canEdit = derived.canEditExpenses
  const isMember = derived.myRole !== null
  const activeView: BalanceView = households.length > 0 ? view : 'person'

  const rows: Row[] =
    activeView === 'person'
      ? derived.suggestions.map((transfer) => ({
          key: `${transfer.fromUserId}>${transfer.toUserId}`,
          from: personParty(members, transfer.fromUserId, meId),
          to: personParty(members, transfer.toUserId, meId),
          amountCents: transfer.amountCents,
          fromIds: [transfer.fromUserId],
          toIds: [transfer.toUserId],
        }))
      : derived.householdSuggestions.map((transfer) => ({
          key: `${transfer.from.key}>${transfer.to.key}`,
          from: unitParty(transfer.from, members, households, meId),
          to: unitParty(transfer.to, members, households, meId),
          amountCents: transfer.amountCents,
          fromIds: transfer.from.memberIds,
          toIds: transfer.to.memberIds,
        }))

  function option(userId: string): PersonOption {
    return {
      userId,
      label:
        userId === meId ? `${memberName(members, userId)} (você)` : memberName(members, userId),
    }
  }

  function pendingCentsOf(row: Row): number {
    return pendingTotalFor(derived.pendingSettlements, row.fromIds, row.toIds)
  }

  /** Quem deve confirmar: o nome, "você" ou, se a pessoa saiu da viagem, o dono. */
  function recipientLabel(userId: string): string {
    if (userId === meId) return 'você'
    return members.some((member) => member.userId === userId)
      ? memberName(members, userId)
      : 'o dono da viagem'
  }

  function dialogProps(state: DialogState): {
    fromOptions: PersonOption[]
    toOptions: PersonOption[]
    draft: SettlementDraft
  } {
    if (state.kind === 'suggestion') {
      const { row } = state
      const fromIds = canEdit ? row.fromIds : row.fromIds.filter((id) => id === meId)
      const from = fromIds.includes(meId) ? meId : (fromIds[0] ?? '')
      return {
        fromOptions: fromIds.map(option),
        toOptions: row.toIds.map(option),
        draft: { fromUserId: from, toUserId: row.toIds[0] ?? '', amountCents: row.amountCents },
      }
    }
    const everyone = members.map((member) => member.userId)
    const fromIds = canEdit ? everyone : [meId]
    const from = fromIds.includes(meId) ? meId : (fromIds[0] ?? '')
    return {
      fromOptions: fromIds.map(option),
      toOptions: everyone.map(option),
      draft: {
        fromUserId: from,
        toUserId: everyone.find((id) => id !== from) ?? '',
        amountCents: null,
      },
    }
  }

  async function submit(values: SettlementFormValues): Promise<string | null> {
    const message = await onRegister(values)
    if (message === null) setDialog(null)
    return message
  }

  const props = dialog ? dialogProps(dialog) : null

  return (
    <section aria-labelledby="finance-suggestions-title">
      <h3 id="finance-suggestions-title" className="text-2xl leading-tight font-normal">
        Quem paga quem
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {activeView === 'household'
          ? 'Sugestão por casal e família, sem pagamentos dentro do mesmo núcleo. '
          : 'Sugestão com o menor número de pagamentos que zera os saldos. '}
        É só uma sugestão: o saldo muda quando um pagamento é registrado.
      </p>

      {rows.length === 0 ? (
        <p className="mt-4 border-t border-foreground/15 pt-4 text-[0.9375rem]">
          Tudo certo: ninguém precisa pagar ninguém agora.
        </p>
      ) : (
        <ul aria-label="Pagamentos sugeridos" className="mt-4 border-t border-foreground/15">
          {rows.map((row) => {
            const canRegister = canEdit || row.fromIds.includes(meId)
            const amount = formatCents(row.amountCents, currency)
            const pendingMatch = findPendingFor(derived.pendingSettlements, row.fromIds, row.toIds)
            const waiting = pendingMatch ? recipientLabel(pendingMatch.toUserId) : null
            const pendingCents = pendingCentsOf(row)
            const covered = pendingCents >= row.amountCents
            const noteId = `suggestion-note-${row.key}`
            const sentence = paymentSentence(row.from, row.to, 'now')
            return (
              <li
                key={row.key}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border py-4"
              >
                <div className="min-w-0">
                  <p className="font-serif text-lg leading-snug break-words">
                    {sentence.lead} <strong className="font-medium">{amount}</strong>{' '}
                    {sentence.tail}
                  </p>
                  {waiting ? (
                    <p id={noteId} className="text-sm text-terracotta">
                      {formatCents(pendingCents, currency)} aguardando confirmação de {waiting}
                      {covered
                        ? '. Já cobre este valor: não registre de novo.'
                        : `. Falta registrar ${formatCents(row.amountCents - pendingCents, currency)}.`}
                    </p>
                  ) : null}
                </div>
                {canRegister ? (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Registrar pagamento: ${paymentText(row.from, row.to, formatCents(covered ? row.amountCents : row.amountCents - pendingCents, currency), 'now')}`}
                    aria-disabled={covered}
                    aria-describedby={waiting ? noteId : undefined}
                    className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
                    onClick={() => {
                      if (covered) return
                      setDialog({
                        kind: 'suggestion',
                        row: { ...row, amountCents: row.amountCents - pendingCents },
                      })
                    }}
                  >
                    Registrar pagamento
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      {isMember && members.length > 1 ? (
        <Button
          type="button"
          variant="link"
          size="inline"
          className="mt-4 min-h-11"
          onClick={() => {
            setDialog({ kind: 'free' })
          }}
        >
          Registrar outro pagamento
        </Button>
      ) : null}

      {dialog && props ? (
        <SettlementDialog
          title={dialog.kind === 'free' ? 'Registrar outro pagamento' : 'Registrar pagamento'}
          description={
            dialog.kind === 'free'
              ? canEdit
                ? 'Diga quem pagou, quem recebeu e quanto. O valor entra nos saldos.'
                : 'Registre um pagamento que você fez a alguém do grupo.'
              : activeView === 'household'
                ? 'A sugestão é entre núcleos, mas o pagamento é gravado entre duas pessoas: escolha quem pagou e quem recebeu.'
                : pendingCentsOf(dialog.row) > 0
                  ? `Já existe um pagamento pendente de ${formatCents(pendingCentsOf(dialog.row), currency)}; o valor sugerido é só a diferença. Confirme o valor e a data.`
                  : 'Confirme o valor e a data. O valor entra nos saldos.'
          }
          fromOptions={props.fromOptions}
          toOptions={props.toOptions}
          draft={props.draft}
          currency={currency}
          tripStartDate={tripStartDate}
          tripEndDate={tripEndDate}
          onSubmit={submit}
          onClose={() => {
            setDialog(null)
          }}
        />
      ) : null}
    </section>
  )
}
