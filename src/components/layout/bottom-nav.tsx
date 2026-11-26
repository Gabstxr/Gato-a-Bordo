import { NavLink } from 'react-router'

import { useAuth } from '@/features/auth/use-auth'
import { cn } from '@/lib/utils'

import { NAV_ITEMS, resolveNavItem } from './nav-items'

/** Menu inferior fixo (< lg). */
export function BottomNav() {
  const { status } = useAuth()
  return (
    <nav
      aria-label="Principal"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border bg-nav/95 backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto grid h-bottom-nav max-w-md grid-cols-3">
        {NAV_ITEMS.map((item) => resolveNavItem(item, status)).map(
          ({ to, label, icon: Icon, end }) => (
            <li key={to} className="flex">
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-md text-xs transition-colors',
                    isActive
                      ? 'font-medium text-primary-ink'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                        isActive && 'bg-primary-soft',
                      )}
                    >
                      <Icon
                        aria-hidden="true"
                        className="size-5"
                        strokeWidth={isActive ? 1.9 : 1.6}
                      />
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            </li>
          ),
        )}
      </ul>
    </nav>
  )
}
