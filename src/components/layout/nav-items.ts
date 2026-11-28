import { Compass, House, LogIn, UserRound, type LucideIcon } from 'lucide-react'

import type { AuthStatus } from '@/features/auth/auth-context'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Ativo só na rota exata (para `/`). */
  end: boolean
  /** Na sidebar, fica separado no fim do menu (ex.: Conta). */
  atEnd?: boolean
  /** Variação exibida quando não há sessão (backend configurado, usuário deslogado). */
  signedOut?: { to: string; label: string; icon: LucideIcon }
}

/** Fonte única dos itens de navegação principal (sidebar e menu inferior). */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/viagens', label: 'Viagens', icon: Compass, end: false },
  {
    to: '/conta',
    label: 'Conta',
    icon: UserRound,
    end: false,
    atEnd: true,
    signedOut: { to: '/entrar', label: 'Entrar', icon: LogIn },
  },
]

/** Item como deve aparecer para o estado de login atual. */
export function resolveNavItem(item: NavItem, status: AuthStatus): Omit<NavItem, 'signedOut'> {
  if (status === 'signed-out' && item.signedOut) {
    return { ...item.signedOut, end: item.end, atEnd: item.atEnd }
  }
  return { to: item.to, label: item.label, icon: item.icon, end: item.end, atEnd: item.atEnd }
}
