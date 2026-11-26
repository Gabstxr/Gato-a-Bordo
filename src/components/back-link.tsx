import { Link } from 'react-router'

import { Button } from '@/components/ui/button'

type BackLinkProps = {
  to: string
  /** Texto do botão, ex.: "Voltar ao roteiro". */
  label: string
}

export function BackLink({ to, label }: BackLinkProps) {
  return (
    <Button asChild variant="outline">
      <Link to={to}>{label}</Link>
    </Button>
  )
}
