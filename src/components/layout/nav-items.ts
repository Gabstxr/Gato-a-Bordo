import { Compass, House, UserRound, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Ativo só na rota exata (para `/`). */
  end: boolean
}

/** Fonte única dos itens de navegação principal (sidebar e menu inferior). */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/viagens', label: 'Viagens', icon: Compass, end: false },
  { to: '/conta', label: 'Conta', icon: UserRound, end: false },
]
