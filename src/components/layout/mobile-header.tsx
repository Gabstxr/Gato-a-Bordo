import { Brand } from '@/components/brand'

/** Cabeçalho compacto do mobile (< lg). */
export function MobileHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md lg:hidden">
      <div className="flex h-14 items-center justify-between px-5">
        <Brand />
        <span className="text-[0.6875rem] tracking-[0.18em] text-muted-foreground uppercase">
          Caderno de viagens
        </span>
      </div>
    </header>
  )
}
