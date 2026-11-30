import { Badge } from '@/components/ui/badge'
import type { MemberView, SettlementView } from '@/features/finance/data/finance-api'
import type { Transfer } from '@/features/finance'
import {
  paymentSentence,
  paymentText,
  personParty,
  type PaymentParty,
} from '@/features/finance/ui/overview/people'
import { formatCents } from '@/lib/money'

import type { Loadable } from './loadable'
import { OverviewPanel } from './overview-panel'

export interface SettlementsData {
  members: readonly MemberView[]
  /** "Quem deve para quem" por pessoa, do motor (partes gravadas e acertos confirmados). */
  debts: readonly Transfer[]
  /** Pagamentos registrados aguardando a confirmação do recebedor. */
  pending: readonly SettlementView[]
}

type SettlementsOverviewProps = {
  state: Loadable<SettlementsData>
  meId: string
  currency: string
}

const LIMIT = 4

/** "Acertos": quem deve a quem e os pagamentos que ainda esperam confirmação. */
export function SettlementsOverview({ state, meId, currency }: SettlementsOverviewProps) {
  return (
    <OverviewPanel
      id="overview-settlements"
      title="Acertos"
      state={state}
      loadingLabel="os acertos"
      errorTitle="Não conseguimos calcular os acertos"
      link={{ to: 'financeiro', label: 'Ver acertos no Financeiro' }}
    >
      {({ members, debts, pending }) => {
        if (members.length === 1) {
          return (
            <p className="text-sm text-muted-foreground">
              Só você na viagem: não há contas para acertar.
            </p>
          )
        }
        if (debts.length === 0 && pending.length === 0) {
          return <p className="text-sm text-muted-foreground">Tudo acertado por enquanto.</p>
        }
        const rows = [
          ...pending.map((settlement) => ({
            key: `p:${settlement.id}`,
            from: personParty(members, settlement.fromUserId, meId),
            to: personParty(members, settlement.toUserId, meId),
            amountCents: settlement.amountCents,
            waiting: true,
          })),
          ...debts.map((transfer) => ({
            key: `d:${transfer.fromUserId}>${transfer.toUserId}`,
            from: personParty(members, transfer.fromUserId, meId),
            to: personParty(members, transfer.toUserId, meId),
            amountCents: transfer.amountCents,
            waiting: false,
          })),
        ]
        const more = rows.length - LIMIT
        return (
          <>
            <ul className="divide-y divide-border">
              {rows.slice(0, LIMIT).map(({ key, ...row }) => (
                <SettlementRow key={key} {...row} currency={currency} />
              ))}
            </ul>
            {more > 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">+{more} no Financeiro</p>
            ) : null}
          </>
        )
      }}
    </OverviewPanel>
  )
}

function SettlementRow({
  from,
  to,
  amountCents,
  waiting,
  currency,
}: {
  from: PaymentParty
  to: PaymentParty
  amountCents: number
  waiting: boolean
  currency: string
}) {
  const tense = waiting ? 'done' : 'owe'
  const amount = formatCents(amountCents, currency)
  const { lead, tail } = paymentSentence(from, to, tense)
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 first:pt-0">
      <span className="sr-only">
        {paymentText(from, to, amount, tense)}
        {waiting ? ', aguardando confirmação' : ''}
      </span>
      <span aria-hidden="true" className="min-w-0 text-[0.9375rem] break-words">
        {lead} <span className="font-mono font-medium tabular-nums">{amount}</span> {tail}
      </span>
      {waiting ? (
        <Badge aria-hidden="true" variant="earth">
          aguardando
        </Badge>
      ) : null}
    </li>
  )
}
