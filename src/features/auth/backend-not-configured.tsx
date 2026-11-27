import { ArrowRight, Unplug } from 'lucide-react'
import { Link } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { EXAMPLE_TRIP_ID } from '@/features/trips/example-trip'
import { cn } from '@/lib/utils'

type BackendNotConfiguredProps = {
  headingLevel?: 'h1' | 'h2' | 'h3'
  /** `compact`: nota curta, sem título nem ações (ex.: no topo do Início). */
  variant?: 'full' | 'compact'
  className?: string
}

/**
 * Estado honesto para telas que dependem do servidor quando o Supabase ainda não foi
 * conectado. Nada de erro técnico nem dados falsos; a pré-visualização continua disponível.
 */
export function BackendNotConfigured({
  headingLevel = 'h2',
  variant = 'full',
  className,
}: BackendNotConfiguredProps) {
  if (variant === 'compact') {
    return (
      <div
        role="note"
        className={cn(
          'flex max-w-xl items-start gap-3 rounded-lg border border-dashed border-input bg-card/60 px-5 py-4 text-sm leading-relaxed text-muted-foreground',
          className,
        )}
      >
        <Unplug aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-terracotta" />
        <p>
          <strong className="font-medium text-foreground">Backend ainda não configurado.</strong>{' '}
          Entrar e criar conta ficam disponíveis quando o app for conectado ao Supabase. A
          pré-visualização funciona desde já.
        </p>
      </div>
    )
  }

  return (
    <EmptyState
      className={className}
      icon={Unplug}
      eyebrow="Servidor desconectado"
      headingLevel={headingLevel}
      title="Backend ainda não configurado"
      description={
        <>
          <p>
            Entrar, criar conta e guardar viagens dependem do servidor do Gato a Bordo, e esta cópia
            do app ainda não foi conectada ao Supabase.
          </p>
          <p className="mt-3">
            Para conectar, quem cuida do projeto precisa definir <code>VITE_SUPABASE_URL</code> e{' '}
            <code>VITE_SUPABASE_ANON_KEY</code>. Enquanto isso, a pré-visualização de layout
            funciona normalmente.
          </p>
        </>
      }
      action={
        <Button asChild variant="outline">
          <Link to={`/viagens/${EXAMPLE_TRIP_ID}`}>
            Abrir pré-visualização
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      }
    />
  )
}
