import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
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
 * Seletor de caderno: um botão "Caderno: <atual>" que abre a lista de cadernos da viagem
 * (disclosure com links). Esc fecha e devolve o foco ao botão; clique fora fecha; setas, Home e
 * End percorrem a lista. Fecha sozinho ao mudar de rota.
 */
export function NotebookSwitcher() {
  const { tripId } = useParams()
  const { pathname } = useLocation()
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const focusOnOpen = useRef(false)
  // Guarda a rota em que foi aberto: ao navegar, `open` volta a ser falso sem efeito extra.
  const [openPath, setOpenPath] = useState<string | null>(null)
  const open = openPath === pathname
  const current = currentModule(pathname, tripId)

  useEffect(() => {
    if (!open) return
    if (focusOnOpen.current) {
      focusOnOpen.current = false
      const links = listRef.current?.querySelectorAll('a') ?? []
      const target = listRef.current?.querySelector('a[aria-current="page"]') ?? links[0]
      if (target instanceof HTMLElement) target.focus()
    }
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpenPath(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  function close(restoreFocus: boolean) {
    setOpenPath(null)
    if (restoreFocus) buttonRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      event.preventDefault()
      close(true)
      return
    }
    const onButton = event.target === buttonRef.current
    if (onButton && event.key === 'ArrowDown') {
      event.preventDefault()
      focusOnOpen.current = true
      setOpenPath(pathname)
      return
    }
    if (!open || onButton) return
    const links = Array.from(listRef.current?.querySelectorAll('a') ?? [])
    const index = links.findIndex((link) => link === document.activeElement)
    let next: number | null = null
    if (event.key === 'ArrowDown') next = (index + 1) % links.length
    else if (event.key === 'ArrowUp') next = (index - 1 + links.length) % links.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = links.length - 1
    if (next !== null) {
      event.preventDefault()
      links[next]?.focus()
    }
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpenPath(open ? null : pathname)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-input bg-card px-4 font-sans text-sm text-muted-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>
          Caderno: <span className="font-medium text-foreground">{current.label}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-4 transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
        />
      </button>
      <ul
        ref={listRef}
        id={listId}
        hidden={!open}
        className="shadow-paper absolute top-full left-0 z-30 mt-2 w-64 max-w-[calc(100vw-2.5rem)] rounded-xl border border-border bg-card p-1.5"
      >
        {TRIP_MODULES.map((module) => {
          const isCurrent = module.slug === current.slug
          const Icon = module.icon
          return (
            <li key={module.slug}>
              <Link
                to={module.path}
                preventScrollReset
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => close(true)}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-lg px-3 font-sans text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
                  isCurrent ? 'font-medium text-primary-ink' : 'text-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex-1">{module.label}</span>
                {isCurrent ? (
                  <Check aria-hidden="true" className="size-4 text-primary-ink" />
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
