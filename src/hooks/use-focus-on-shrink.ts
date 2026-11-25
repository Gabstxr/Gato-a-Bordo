import { useEffect, useRef } from 'react'

/**
 * Quando uma lista diminui (item removido) e o foco se perdeu no `body` (o botão que o tinha
 * saiu da página), leva o foco para `getTarget()` (ex.: o título da lista, com tabIndex -1).
 */
export function useFocusOnShrink(count: number, getTarget: () => HTMLElement | null): void {
  const previous = useRef(count)
  const targetRef = useRef(getTarget)

  useEffect(() => {
    targetRef.current = getTarget
  }, [getTarget])

  useEffect(() => {
    const shrank = count < previous.current
    previous.current = count
    if (!shrank) return
    const active = document.activeElement
    if (active === null || active === document.body || !active.isConnected) {
      targetRef.current()?.focus()
    }
  }, [count])
}
