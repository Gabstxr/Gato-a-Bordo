import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { matchPath, NavLink, useLocation } from 'react-router'

import { Brand } from '@/components/brand'
import { useAuth } from '@/features/auth/use-auth'
import { cn } from '@/lib/utils'

import { NAV_ITEMS, resolveNavItem } from './nav-items'
import { SidebarTrips } from './sidebar-trips'

const TRIPS_PATH = '/viagens'

/**
 * Onde a navegação está em relação às viagens: `null` fora da aba Viagens, `''` na lista e o id
 * (primeiro segmento) dentro de uma viagem.
 */
function tripsSection(pathname: string): string | null {
  const match = matchPath(`${TRIPS_PATH}/*`, pathname)
  if (!match) return null
  return match.params['*']?.split('/')[0] ?? ''
}

/** Navegação lateral fixa (≥ lg). */
export function Sidebar() {
  const { status } = useAuth()
  const { pathname } = useLocation()
  const section = tripsSection(pathname)
  // O submenu segue a rota: abre ao entrar na aba Viagens ou numa viagem (por qualquer caminho) e
  // fecha ao sair dela. O botão vale até a próxima mudança de viagem ou de aba.
  const [tripsOpen, setTripsOpen] = useState(section !== null)
  const [openedFor, setOpenedFor] = useState(section)
  if (openedFor !== section) {
    setOpenedFor(section)
    setTripsOpen(section !== null)
  }
  const tripsListId = useId()
  // Só há lista de viagens com sessão; sem ela, "Viagens" fica sem submenu.
  const hasTripList = status === 'signed-in'
  const items = NAV_ITEMS.map((item) => resolveNavItem(item, status))

  function renderItem({ to, label, icon: Icon, end }: (typeof items)[number]) {
    const expandable = hasTripList && to === TRIPS_PATH
    return (
      <li key={to}>
        <div className="relative">
          <NavLink
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-11 items-center gap-3 rounded-md px-4 text-[0.9375rem] transition-colors',
                expandable && 'pr-12',
                isActive
                  ? 'bg-primary-soft/70 font-medium text-primary-ink'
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
          {expandable ? (
            <button
              type="button"
              aria-expanded={tripsOpen}
              aria-controls={tripsListId}
              aria-label={tripsOpen ? 'Ocultar lista de viagens' : 'Mostrar lista de viagens'}
              onClick={() => setTripsOpen((open) => !open)}
              className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            >
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-4 transition-transform motion-reduce:transition-none',
                  tripsOpen ? 'rotate-0' : '-rotate-90',
                )}
              />
            </button>
          ) : null}
        </div>
        {expandable ? <SidebarTrips id={tripsListId} hidden={!tripsOpen} /> : null}
      </li>
    )
  }

  return (
    <div className="fixed inset-y-0 left-0 z-30 hidden w-66 flex-col border-r border-border bg-nav lg:flex">
      <div className="px-8 pt-10 pb-12">
        <Brand size="lg" />
        <p className="mt-2 text-xs text-muted-foreground">Caderno de viagens em grupo</p>
      </div>

      <nav aria-label="Principal" className="flex min-h-0 flex-1 flex-col px-4">
        <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto pb-4">
          {items.filter((item) => !item.atEnd).map(renderItem)}
        </ul>
        <ul className="mt-auto flex shrink-0 flex-col gap-1 py-3">
          {items.filter((item) => item.atEnd).map(renderItem)}
        </ul>
      </nav>

      <figure className="shrink-0 border-t border-border px-8 py-8">
        <blockquote className="font-serif text-lg leading-snug text-foreground/80 italic">
          “Toda viagem começa numa página em branco.”
        </blockquote>
        <figcaption className="eyebrow mt-3">Gato a Bordo</figcaption>
      </figure>
    </div>
  )
}
