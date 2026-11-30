import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link, useLocation, useParams } from 'react-router'

import { cn } from '@/lib/utils'

import { TRIP_MODULES, type TripModule } from './trip-modules'

/** Módulo atual a partir do primeiro segmento depois de `/viagens/:tripId`. */
function currentModule(pathname: string, tripId: string | undefined): TripModule {
  const base = `/viagens/${tripId ?? ''}`
  const rest = pathname.startsWith(base) ? pathname.slice(base.length) : ''
  const segment = rest.split('/').find((part) => part !== '') ?? ''
  return TRIP_MODULES.find((module) => module.path === segment) ?? TRIP_MODULES[0]!
}

/**
 * Cadernos da viagem sempre visíveis: uma fileira de links (pílulas) com o atual marcado por
 * `aria-current="page"`. Em telas estreitas a fileira rola na horizontal e o caderno atual é
 * trazido para dentro da área visível ao trocar de rota. Subrotas (`financeiro/nova`) mantêm o
 * caderno do primeiro segmento.
 */
export function NotebookNav() {
  const { tripId } = useParams()
  const { pathname } = useLocation()
  const listRef = useRef<HTMLUListElement>(null)
  const current = currentModule(pathname, tripId)

  useEffect(() => {
    const list = listRef.current
    const active = list?.querySelector<HTMLElement>('a[aria-current="page"]')
    if (!list || !active || typeof list.scrollTo !== 'function') return
    // A lista é `relative`: offsetLeft do link já é relativo a ela.
    const left = active.offsetLeft
    const right = left + active.offsetWidth
    if (left < list.scrollLeft || right > list.scrollLeft + list.clientWidth) {
      // 40px: além dos 2rem esmaecidos na borda.
      list.scrollTo({ left: Math.max(0, left - 40) })
    }
  }, [current.slug])

  const overflow = useOverflowEdges(listRef)

  return (
    <ul
      ref={listRef}
      className={cn(
        'relative -m-1 flex [scrollbar-width:none] gap-1 overflow-x-auto p-1 [&::-webkit-scrollbar]:hidden',
        overflow.start && overflow.end
          ? '[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]'
          : overflow.end
            ? '[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]'
            : overflow.start
              ? '[mask-image:linear-gradient(to_left,black_calc(100%-2rem),transparent)]'
              : undefined,
      )}
    >
      {TRIP_MODULES.map((module) => {
        const isCurrent = module.slug === current.slug
        const Icon = module.icon
        return (
          <li key={module.slug} className="shrink-0">
            <Link
              to={module.path}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-sans text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none xl:px-4',
                isCurrent
                  ? 'bg-primary font-medium text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <Icon aria-hidden="true" className="hidden size-4 shrink-0 xl:block" />
              {module.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Diz se a lista tem mais conteúdo à esquerda (`start`) ou à direita (`end`), para esmaecer a borda
 * e mostrar que a fileira rola (a barra de rolagem fica escondida).
 */
function useOverflowEdges(ref: RefObject<HTMLElement | null>) {
  const [edges, setEdges] = useState({ start: false, end: false })

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const max = element.scrollWidth - element.clientWidth
      const next = { start: element.scrollLeft > 1, end: element.scrollLeft < max - 1 }
      setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next))
    }
    update()
    element.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(element)
    return () => {
      element.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [ref])

  return edges
}
