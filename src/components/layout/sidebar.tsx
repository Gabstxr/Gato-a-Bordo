import { NavLink } from 'react-router'

import { Brand } from '@/components/brand'
import { useAuth } from '@/features/auth/use-auth'
import { ThemeToggle } from '@/features/theme/theme-toggle'
import { cn } from '@/lib/utils'

import { NAV_ITEMS, resolveNavItem } from './nav-items'

/** Navegação lateral fixa (≥ lg). */
export function Sidebar() {
  const { status } = useAuth()
  return (
    <div className="fixed inset-y-0 left-0 z-30 hidden w-66 flex-col border-r border-border bg-nav lg:flex">
      <div className="px-8 pt-10 pb-12">
        <Brand size="lg" />
        <p className="mt-2 text-xs text-muted-foreground">Caderno de viagens em grupo</p>
      </div>

      <nav aria-label="Principal" className="px-4">
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => resolveNavItem(item, status)).map(
            ({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'relative flex min-h-11 items-center gap-3 rounded-md px-4 text-[0.9375rem] transition-colors',
                      isActive
                        ? 'bg-primary-soft/70 font-medium text-primary'
                        : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary transition-opacity',
                          isActive ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <Icon aria-hidden="true" className="size-4.5" strokeWidth={1.6} />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ),
          )}
        </ul>
      </nav>

      <div className="mt-auto flex items-center justify-between px-8 pb-4">
        <span className="text-xs text-muted-foreground">Aparência</span>
        <ThemeToggle />
      </div>

      <figure className="border-t border-border px-8 py-8">
        <blockquote className="font-serif text-lg leading-snug text-foreground/80 italic">
          “Toda viagem começa numa página em branco.”
        </blockquote>
        <figcaption className="eyebrow mt-3">Tripbook</figcaption>
      </figure>
    </div>
  )
}
