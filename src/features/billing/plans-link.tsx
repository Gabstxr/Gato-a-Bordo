import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { billingUrl } from './billing-url'

/** Link para os planos; não aparece com a cobrança desligada. */
export function PlansLink({ children }: { children: ReactNode }) {
  if (billingUrl() === null) return null
  return (
    <Link
      to="/planos"
      className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
    >
      {children}
    </Link>
  )
}
