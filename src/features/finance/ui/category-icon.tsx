import { BedDouble, Car, ShoppingBag, Tag, Ticket, Utensils, type LucideIcon } from 'lucide-react'

import type { ExpenseCategory } from '@/features/finance/data/finance-api'
import { cn } from '@/lib/utils'

const ICONS: Record<ExpenseCategory, LucideIcon> = {
  hospedagem: BedDouble,
  transporte: Car,
  alimentacao: Utensils,
  passeios: Ticket,
  compras: ShoppingBag,
  outros: Tag,
}

/** Ícone decorativo da categoria, num círculo suave; o nome da categoria vem sempre em texto. */
export function CategoryIcon({
  category,
  className,
}: {
  category: ExpenseCategory
  className?: string
}) {
  const Icon = ICONS[category]
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-ink',
        className,
      )}
    >
      <Icon className="size-4" />
    </span>
  )
}
