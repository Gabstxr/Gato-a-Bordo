import { Brand } from '@/components/brand'
import { ThemeToggle } from '@/features/theme/theme-toggle'

/** Cabeçalho compacto do mobile (< lg). */
export function MobileHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-nav/90 backdrop-blur-md lg:hidden">
      <div className="flex h-14 items-center justify-between px-5">
        <Brand />
        <div className="flex items-center gap-3">
          <span className="hidden text-[0.6875rem] tracking-[0.18em] text-muted-foreground uppercase min-[400px]:inline">
            Caderno de viagens
          </span>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
