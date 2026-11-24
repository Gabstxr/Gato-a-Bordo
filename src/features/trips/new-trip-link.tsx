import { Plus } from 'lucide-react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'

type NewTripLinkProps = {
  variant?: 'default' | 'outline'
  className?: string
}

/** Link com cara de botão para `/viagens/nova`. Só use quando houver sessão e backend. */
export function NewTripLink({ variant = 'default', className }: NewTripLinkProps) {
  return (
    <Button asChild variant={variant} className={className}>
      <Link to="/viagens/nova">
        <Plus aria-hidden="true" />
        Nova viagem
      </Link>
    </Button>
  )
}
