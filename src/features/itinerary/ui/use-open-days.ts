import { useState } from 'react'

import type { DayGroup } from '@/features/itinerary/data/itinerary-days'
import {
  defaultOpenDays,
  readOpenDays,
  writeOpenDays,
} from '@/features/itinerary/data/itinerary-open-days'

/**
 * Quais dias do roteiro estão abertos. Começa pelo que a pessoa deixou nesta sessão (por viagem)
 * ou, sem nada guardado, pelo padrão (hoje, ou o primeiro dia com itens). `revealDay` (a âncora
 * `#dia-…` da volta do formulário) sempre começa aberto.
 */
export function useOpenDays(
  tripId: string,
  days: readonly DayGroup[],
  today: string,
  revealDay: string | null,
) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const initial = new Set(readOpenDays(tripId) ?? defaultOpenDays(days, today))
    if (revealDay !== null) initial.add(revealDay)
    return initial
  })

  function toggle(day: string) {
    const next = new Set(open)
    if (next.has(day)) next.delete(day)
    else next.add(day)
    setOpen(next)
    writeOpenDays(tripId, [...next])
  }

  return { isOpen: (day: string) => open.has(day), toggle }
}
