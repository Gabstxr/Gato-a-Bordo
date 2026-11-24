import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type EmptyStateProps = {
  icon?: LucideIcon
  eyebrow?: string
  title: string
  description: ReactNode
  /** Ações (botões/links). Só inclua ações que funcionam hoje. */
  action?: ReactNode
  /** `h1` quando o estado vazio é o conteúdo principal da página (ex.: rota sem backend). */
  headingLevel?: 'h1' | 'h2' | 'h3'
  className?: string
}

/** Estado vazio editorial: página em branco com linhas finas e texto honesto. */
export function EmptyState({
  icon: Icon,
  eyebrow,
  title,
  description,
  action,
  headingLevel = 'h2',
  className,
}: EmptyStateProps) {
  const Heading = headingLevel

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-lg border border-dashed border-input bg-card/60 px-6 py-10 sm:px-10 sm:py-14',
        className,
      )}
    >
      {/* Pauta de caderno, puramente decorativa */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_1.4rem,var(--border)_1.4rem,var(--border)_calc(1.4rem+1px))] [mask-image:linear-gradient(to_top,black,transparent)] opacity-70"
      />
      {/* pb-6 + py-10 do card mantêm o texto acima da pauta (h-14) */}
      <div className="relative flex max-w-lg flex-col items-start pb-6">
        {Icon ? (
          <span className="mb-6 inline-flex size-12 items-center justify-center rounded-full border border-border bg-background text-terracotta">
            <Icon aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </span>
        ) : null}
        {eyebrow ? <p className="eyebrow mb-3">{eyebrow}</p> : null}
        <Heading className="text-[1.75rem] leading-tight font-normal sm:text-[2rem]">
          {title}
        </Heading>
        <div className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {description}
        </div>
        {action ? <div className="mt-7 flex flex-wrap items-center gap-3">{action}</div> : null}
      </div>
    </div>
  )
}
