import { NavLink } from 'react-router'

import { Skeleton } from '@/components/ui/skeleton'
import { useTripLinks } from '@/features/trips/use-trip-links'
import { cn } from '@/lib/utils'

/**
 * Viagens do usuário um nível abaixo de "Viagens" na sidebar, com a viagem aberta marcada
 * (`aria-current="page"` do NavLink, válido também nas subrotas da viagem). Fechada, continua
 * montada (`hidden`) para não buscar de novo ao reabrir.
 */
export function SidebarTrips({ id, hidden }: { id: string; hidden: boolean }) {
  const { links, status, retry } = useTripLinks()

  if (status === 'unavailable') return null

  return (
    <div id={id} hidden={hidden} className="mt-1 ml-6.5 border-l border-border">
      {status === 'loading' ? (
        <div aria-busy="true" className="flex flex-col gap-3 py-3 pl-4">
          <span className="sr-only">Carregando viagens…</span>
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3.5 w-1/2" />
        </div>
      ) : status === 'error' ? (
        <div className="py-2 pl-4 text-sm text-muted-foreground">
          <p>Não conseguimos carregar as viagens.</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-11 rounded-md font-medium text-primary-ink underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Tentar de novo
          </button>
        </div>
      ) : links.length === 0 ? (
        <p className="py-3 pl-4 text-sm text-muted-foreground">Nenhuma viagem ainda.</p>
      ) : (
        <ul className="flex flex-col">
          {links.map((trip) => (
            <li key={trip.id}>
              <NavLink
                to={`/viagens/${trip.id}`}
                title={trip.title}
                className={({ isActive }) =>
                  cn(
                    'relative -ml-px flex min-h-11 items-center border-l-2 pr-3 pl-4 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                    isActive
                      ? 'border-primary font-medium text-primary-ink'
                      : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground',
                  )
                }
              >
                <span className="truncate">{trip.title}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
