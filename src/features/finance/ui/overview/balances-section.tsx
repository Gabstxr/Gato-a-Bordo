import { User, Users } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import type { FinanceDerived } from '@/features/finance/data/use-trip-finance'
import { formatCents } from '@/lib/money'

import { memberName, unitName } from './people'

export type BalanceView = 'person' | 'household'

type BalancesSectionProps = {
  derived: FinanceDerived
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  meId: string
  currency: string
  view: BalanceView
  onViewChange: (view: BalanceView) => void
}

type Row = { key: string; name: string; detail: string | null; isMe: boolean; cents: number }

function BalanceText({ cents, currency }: { cents: number; currency: string }) {
  if (cents > 0) {
    return (
      <span className="font-mono font-medium text-primary-ink tabular-nums">
        Recebe {formatCents(cents, currency)}
      </span>
    )
  }
  if (cents < 0) {
    return (
      <span className="font-mono font-medium text-terracotta tabular-nums">
        Deve {formatCents(-cents, currency)}
      </span>
    )
  }
  return <span className="text-muted-foreground">Quite</span>
}

/** Quanto cada um tem a receber ou deve, por pessoa ou por casal/família. */
export function BalancesSection({
  derived,
  members,
  households,
  meId,
  currency,
  view,
  onViewChange,
}: BalancesSectionProps) {
  const hasHouseholds = households.length > 0
  const activeView: BalanceView = hasHouseholds ? view : 'person'

  const rows: Row[] =
    activeView === 'person'
      ? derived.balances.map((balance) => ({
          key: balance.userId,
          name: memberName(members, balance.userId),
          detail: null,
          isMe: balance.userId === meId,
          cents: balance.balanceCents,
        }))
      : derived.householdBalances.map((unit) => ({
          key: unit.key,
          name: unitName(unit, members, households, meId),
          detail:
            unit.householdId === null
              ? null
              : unit.memberIds.map((id) => memberName(members, id)).join(', '),
          isMe: unit.memberIds.includes(meId),
          cents: unit.balanceCents,
        }))

  return (
    <section aria-labelledby="finance-balances-title">
      <h3 id="finance-balances-title" className="text-2xl leading-tight font-normal">
        Saldos
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">Quem recebe e quem deve.</p>

      {hasHouseholds ? (
        <div role="group" aria-label="Ver saldos" className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant={activeView === 'person' ? 'default' : 'outline'}
            aria-pressed={activeView === 'person'}
            onClick={() => {
              onViewChange('person')
            }}
          >
            Por pessoa
          </Button>
          <Button
            type="button"
            variant={activeView === 'household' ? 'default' : 'outline'}
            aria-pressed={activeView === 'household'}
            onClick={() => {
              onViewChange('household')
            }}
          >
            Por casal e família
          </Button>
        </div>
      ) : null}

      <ul aria-label="Saldos" className="mt-3 divide-y divide-border">
        {rows.map((row) => (
          <li
            key={row.key}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
              >
                {activeView === 'person' ? (
                  <User className="size-4" />
                ) : (
                  <Users className="size-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[0.9375rem] leading-tight font-medium break-words">
                  {row.name}
                  {row.isMe ? (
                    <Badge variant="secondary" className="ml-2 align-middle">
                      {activeView === 'person' ? 'Você' : 'Inclui você'}
                    </Badge>
                  ) : null}
                </p>
                {row.detail ? <p className="text-xs text-muted-foreground">{row.detail}</p> : null}
              </div>
            </div>
            <p className="text-[0.9375rem]">
              <BalanceText cents={row.cents} currency={currency} />
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
