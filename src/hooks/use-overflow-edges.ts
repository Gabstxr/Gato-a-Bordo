import { useEffect, useState, type RefObject } from 'react'

export interface OverflowEdges {
  /** Há conteúdo escondido à esquerda. */
  start: boolean
  /** Há conteúdo escondido à direita. */
  end: boolean
}

/**
 * Diz se a lista tem mais conteúdo à esquerda (`start`) ou à direita (`end`), para esmaecer a borda
 * e mostrar que a fileira rola (a barra de rolagem fica escondida).
 */
export function useOverflowEdges(ref: RefObject<HTMLElement | null>): OverflowEdges {
  const [edges, setEdges] = useState<OverflowEdges>({ start: false, end: false })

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

/** Esmaece (2rem) a borda de onde ainda há conteúdo escondido. */
export function overflowMaskClass({ start, end }: OverflowEdges): string | undefined {
  if (start && end) {
    return '[mask-image:linear-gradient(to_right,transparent,black_2rem,black_calc(100%-2rem),transparent)]'
  }
  if (end) return '[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)]'
  if (start) return '[mask-image:linear-gradient(to_left,black_calc(100%-2rem),transparent)]'
  return undefined
}

/**
 * Traz o filho para a área visível da lista (que precisa ser `relative`), deixando 40px de folga
 * além dos 2rem esmaecidos na borda. Não faz nada se ele já está visível.
 */
export function scrollChildIntoList(list: HTMLElement, child: HTMLElement): void {
  if (typeof list.scrollTo !== 'function') return
  const left = child.offsetLeft
  const right = left + child.offsetWidth
  if (left < list.scrollLeft || right > list.scrollLeft + list.clientWidth) {
    list.scrollTo({ left: Math.max(0, left - 40) })
  }
}
