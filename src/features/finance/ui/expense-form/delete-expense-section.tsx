import { Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { deleteExpense } from '@/features/finance/data/finance-api'
import { financeErrorMessage } from '@/features/finance/data/finance-errors'
import type { TripbookClient } from '@/lib/supabase'

type DeleteExpenseSectionProps = {
  client: TripbookClient
  tripId: string
  expenseId: string
  description: string
  /** Chamado depois que a despesa foi apagada. */
  onDeleted: () => void
}

/** "Apagar despesa" com confirmação; a falha aparece dentro do diálogo. */
export function DeleteExpenseSection({
  client,
  tripId,
  expenseId,
  description,
  onDeleted,
}: DeleteExpenseSectionProps) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  async function confirm() {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError(null)
    try {
      const result = await deleteExpense(client, tripId, expenseId)
      if (result.ok) onDeleted()
      else setError(financeErrorMessage(result.reason, result.code))
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <section aria-labelledby="apagar-despesa" className="mt-12 border-t border-border pt-8">
      <h3 id="apagar-despesa" className="text-xl font-normal">
        Apagar despesa
      </h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        A despesa sai da lista e os saldos de todos são recalculados. Isso não pode ser desfeito.
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-4 text-destructive"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
      >
        <Trash2 aria-hidden="true" />
        Apagar despesa
      </Button>
      {open ? (
        <ConfirmDialog
          title="Apagar esta despesa?"
          description={
            <p>
              &ldquo;{description}&rdquo; será removida da viagem, junto com a divisão entre as
              pessoas.
            </p>
          }
          confirmLabel="Sim, apagar"
          destructive
          pending={pending}
          error={error}
          onConfirm={() => void confirm()}
          onClose={() => {
            if (!inFlight.current) setOpen(false)
          }}
        />
      ) : null}
    </section>
  )
}
