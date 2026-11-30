import { useEffect, useId, useRef } from 'react'

import { HOUSEHOLD_KIND_LABELS } from '@/features/finance/data/category-labels'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'

type HouseholdShortcutProps = {
  household: HouseholdView
  members: readonly MemberView[]
  /** Quantos desses membros estão marcados. */
  selectedCount: number
  disabled?: boolean
  onToggle: (checked: boolean) => void
}

/**
 * Atalho que marca ou desmarca todos os membros de um núcleo. Só muda a seleção: a divisão
 * continua sendo por pessoa (um casal vale 2 cotas, 1 por pessoa).
 */
export function HouseholdShortcut({
  household,
  members,
  selectedCount,
  disabled = false,
  onToggle,
}: HouseholdShortcutProps) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const all = selectedCount === members.length
  const some = selectedCount > 0 && !all

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some
  }, [some])

  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-input bg-card px-4 py-2 text-sm"
    >
      <input
        ref={ref}
        id={id}
        type="checkbox"
        checked={all}
        disabled={disabled}
        onChange={(event) => {
          onToggle(event.target.checked)
        }}
        className="size-5 shrink-0 accent-primary-ink"
      />
      <span>
        <span className="font-medium">
          {HOUSEHOLD_KIND_LABELS[household.kind]}
          {/* Sem nome, o rótulo já são as pessoas (listadas logo depois). */}
          {household.customName === null ? null : ` ${household.name}`}
        </span>
        <span className="text-muted-foreground">
          {' '}
          · {members.map((member) => member.displayName).join(' e ')}
        </span>
      </span>
    </label>
  )
}
