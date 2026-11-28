import { ArrowRight, Clock, Plus } from 'lucide-react'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { findPendingFor, pendingTotalFor } from '@/features/finance'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import type { FinanceDerived } from '@/features/finance/data/use-trip-finance'
import { formatCents } from '@/lib/money'

import type { BalanceView } from './balances-section'
import { memberName, paymentText, personParty, unitParty, type PaymentParty } from './people'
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
 * "Quem deve para quem". Na visão por núcleo a dívida é entre núcleos; para registrar, o diálogo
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
        Quem deve para quem
      </h3>

      {rows.length === 0 ? (
        <p className="mt-3 text-[0.9375rem] text-muted-foreground">Ninguém deve nada.</p>
      ) : (
        <ul
          aria-label="Quem deve para quem"
          className="mt-3 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]"
        >
          {rows.map((row) => {
            const canRegister = canEdit || row.fromIds.includes(meId)
            const amount = formatCents(row.amountCents, currency)
            const pendingMatch = findPendingFor(derived.pendingSettlements, row.fromIds, row.toIds)
            const waiting = pendingMatch ? recipientLabel(pendingMatch.toUserId) : null
            const pendingCents = pendingCentsOf(row)
            const covered = pendingCents >= row.amountCents
            const noteId = `suggestion-note-${row.key}`
            const missing = formatCents(row.amountCents - pendingCents, currency)
            const registerLabel = pendingCents > 0 ? `Registrar ${missing}` : 'Registrar pagamento'
            return (
              <li key={row.key}>
                <div className="flex h-full flex-col gap-3 rounded-lg border border-border bg-background p-4">
                  {/* Frase inteira para leitor de tela; a parte visual destaca nomes e valor. */}
                  <p className="sr-only">{paymentText(row.from, row.to, amount, 'owe')}</p>
                  <div
                    aria-hidden="true"
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <p className="flex min-w-0 items-center gap-1.5 text-[0.9375rem]">
                      <span title={row.from.name} className="truncate font-medium">
                        {row.from.name}
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                      <span title={row.to.name} className="truncate font-medium">
                        {row.to.name}
                      </span>
                    </p>
                    {row.from.me ? (
                      <Badge variant="earth">Você deve</Badge>
                    ) : row.to.me ? (
                      <Badge>Você recebe</Badge>
                    ) : null}
                  </div>
                  <p aria-hidden="true" className="font-serif text-3xl leading-none">
                    {amount}
                  </p>
                  {waiting ? (
                    <p id={noteId} className="flex items-start gap-1.5 text-sm text-terracotta">
                      <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      <span>
                        {formatCents(pendingCents, currency)} aguardando confirmação de {waiting}
                        {covered ? '. Já cobre o valor.' : `. Falta ${missing}.`}
                      </span>
                    </p>
                  ) : null}
                  {canRegister ? (
                    covered ? (
                      <Badge variant="earth" className="mt-auto">
                        Aguardando confirmação
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        aria-label={`${registerLabel}: ${paymentText(row.from, row.to, missing, 'owe')}`}
                        aria-describedby={waiting ? noteId : undefined}
                        className="mt-auto w-full"
                        onClick={() => {
                          setDialog({
                            kind: 'suggestion',
                            row: { ...row, amountCents: row.amountCents - pendingCents },
                          })
                        }}
                      >
                        {registerLabel}
                      </Button>
                    )
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {isMember && members.length > 1 ? (
        <Button
          type="button"
          variant="ghost"
          className="mt-2 -ml-2 text-primary-ink"
          onClick={() => {
            setDialog({ kind: 'free' })
          }}
        >
          <Plus aria-hidden="true" />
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
                : 'Registre um pagamento que você fez.'
              : activeView === 'household'
                ? 'Escolha quem pagou e quem recebeu em cada casal/família.'
                : pendingCentsOf(dialog.row) > 0
                  ? `${formatCents(pendingCentsOf(dialog.row), currency)} já estão aguardando confirmação. Aqui vai só o que falta. Confira o valor e a data.`
                  : 'Confira o valor e a data.'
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
