import { useEffect, useRef, type RefObject } from 'react'
import { useLocation } from 'react-router'

/**
 * Ao trocar de rota, se a página estiver rolada além do elemento marcado por `anchorRef`,
 * volta a rolagem até ele (descontando o `top` do elemento sticky `stickyRef`).
 * Usado nas abas da viagem: o leitor vê o início do novo caderno sem ser jogado de volta à capa.
 * Os links que disparam essa navegação devem usar `preventScrollReset`.
 */
export function useKeepInViewOnNavigate(
  anchorRef: RefObject<HTMLElement | null>,
  stickyRef: RefObject<HTMLElement | null>,
) {
  const { pathname } = useLocation()
  const previous = useRef(pathname)

  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname

    const anchor = anchorRef.current
    if (!anchor) return
    const stickyTop = stickyRef.current ? parseFloat(getComputedStyle(stickyRef.current).top) : 0
    const target = anchor.getBoundingClientRect().top + window.scrollY - (stickyTop || 0)
    if (window.scrollY > target) window.scrollTo({ top: target })
  }, [pathname, anchorRef, stickyRef])
}
