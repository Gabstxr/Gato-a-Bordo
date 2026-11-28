import { Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'

/**
 * Ação secundária de apagar um pagamento: lixeira discreta (44px), que só ganha a cor de
 * destrutivo no hover ou no foco. A confirmação continua no `ConfirmDialog` de quem a usa.
 */
export function DeletePaymentButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      className="shrink-0 text-muted-foreground hover:bg-transparent hover:text-destructive focus-visible:text-destructive"
      onClick={onClick}
    >
      <Trash2 aria-hidden="true" />
    </Button>
  )
}
