import type { RealtimeStatus } from './trip-channel'

/**
 * Indicador discreto da conexão em tempo real. Ao vivo: só um ponto (texto para leitor de tela,
 * sem anúncio). Reconectando: texto visível, anunciado com `role="status"`. Conectando: nada.
 */
export function RealtimeIndicator({ status }: { status: RealtimeStatus | null }) {
  if (status === 'live') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
        <span aria-hidden="true" className="size-2 rounded-full bg-lagoon" />
        <span className="sr-only">Atualização ao vivo ativa</span>
      </span>
    )
  }
  if (status === 'reconnecting') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground"
      >
        <span aria-hidden="true" className="size-2 rounded-full bg-terracotta-deco" />
        Reconectando…
      </span>
    )
  }
  return null
}
