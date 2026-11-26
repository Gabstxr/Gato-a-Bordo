import { cn } from '@/lib/utils'

type StampProps = {
  /** Texto do carimbo (ex.: o destino). É cortado em até 3 linhas e vira caixa alta. */
  children: string
  className?: string
}

/**
 * Carimbo decorativo: círculo com borda dupla lavanda, texto em DM Mono e leve rotação. Fica
 * sobre fotos (por isso o fundo `card` quase opaco, que garante o contraste do texto). Sempre
 * `aria-hidden`: o texto precisa existir também em outro lugar acessível da tela. Posicione com
 * `className` (ex.: `absolute right-3 bottom-3`).
 */
export function Stamp({ children, className }: StampProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-20 -rotate-12 place-items-center rounded-full border-2 border-primary bg-card/90 outline-1 -outline-offset-[7px] outline-primary outline-dashed select-none',
        className,
      )}
    >
      <span className="line-clamp-3 px-3 text-center font-mono text-[0.625rem] leading-tight font-medium tracking-wider break-words text-primary-ink uppercase">
        {children}
      </span>
    </span>
  )
}
