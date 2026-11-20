import { useEffect, useRef, type RefObject } from 'react'
import { useLocation } from 'react-router'

const TRIP_PATH = /^\/viagens\/([^/]+)/

/** Mesma viagem = troca de aba (Financeiro, Roteiro...), não uma página nova. */
function isSameTrip(a: string, b: string): boolean {
  const tripA = TRIP_PATH.exec(a)?.[1]
  return tripA !== undefined && tripA === TRIP_PATH.exec(b)?.[1]
}

/**
 * Em navegação de SPA o leitor de tela não percebe a troca de página.
 * Ao mudar de página, move o foco para o `<main>` (tabIndex -1) sem rolar a tela,
 * para que o novo conteúdo seja anunciado. Trocas de aba dentro da mesma viagem mantêm o foco
 * na aba clicada. O carregamento inicial não move o foco.
 */
export function useFocusMainOnPageChange(mainRef: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation()
  const previous = useRef(pathname)

  useEffect(() => {
    const before = previous.current
    previous.current = pathname
    if (before === pathname || isSameTrip(before, pathname)) return
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname, mainRef])
}
