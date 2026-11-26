import { useEffect, useState } from 'react'

import {
  ILLUSTRATION_LOADERS,
  ILLUSTRATION_SIZES,
  type IllustrationData,
  type IllustrationName,
} from '@/components/illustrations/registry'
import { cn } from '@/lib/utils'

type IllustrationProps = {
  name: IllustrationName
  /** Controla o tamanho (a largura, em geral: `w-40`); a altura segue a proporção do desenho. */
  className?: string
}

/**
 * Desenho decorativo (gatinhos e ícones). Pinta com `currentColor`; o desenho é carregado sob
 * demanda e o espaço é reservado pela proporção, então a página não pula quando ele chega.
 */
export function Illustration({ name, className }: IllustrationProps) {
  const [loaded, setLoaded] = useState<{ name: IllustrationName; data: IllustrationData } | null>(
    null,
  )

  useEffect(() => {
    let active = true
    ILLUSTRATION_LOADERS[name]().then(
      (data) => {
        if (active) setLoaded({ name, data })
      },
      () => {
        // Falha de rede ao carregar o chunk: o desenho é só enfeite, o espaço fica vazio.
      },
    )
    return () => {
      active = false
    }
  }, [name])

  const { width, height } = ILLUSTRATION_SIZES[name]
  const data = loaded?.name === name ? loaded.data : null

  return (
    <span
      aria-hidden="true"
      className={cn('inline-block w-32 shrink-0 text-foreground', className)}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      {data ? (
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox={data.viewBox}
          fill="currentColor"
          className="block size-full"
        >
          <path fillRule="evenodd" d={data.d} />
        </svg>
      ) : null}
    </span>
  )
}
