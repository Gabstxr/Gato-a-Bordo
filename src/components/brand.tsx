import { Link } from 'react-router'

import { cn } from '@/lib/utils'

type BrandProps = {
  className?: string
  size?: 'default' | 'lg'
}

/** Logotipo tipográfico do Gato a Bordo: serifada com um ponto terroso. */
export function Brand({ className, size = 'default' }: BrandProps) {
  return (
    <Link
      to="/"
      aria-label="Gato a Bordo, ir para o início"
      className={cn(
        // min-h-11: alvo de toque de 44px sem alterar o tamanho visual do logotipo
        'inline-flex min-h-11 items-center rounded-sm font-serif leading-none font-normal tracking-tight text-primary-ink',
        size === 'lg' ? 'text-[1.75rem]' : 'text-[1.375rem]',
        className,
      )}
    >
      <span aria-hidden="true" className="inline-flex items-baseline">
        <span className="italic">Gato</span>
        <span className="ml-[0.25em]">a Bordo</span>
        <span className="ml-0.5 inline-block size-1.5 rounded-full bg-terracotta" />
      </span>
    </Link>
  )
}
