import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, type To } from 'react-router'

import { ErrorState } from '@/components/error-state'
import { Skeleton } from '@/components/ui/skeleton'

import type { Loadable } from './loadable'

type OverviewPanelProps<T> = {
  id: string
  title: string
  /** Texto curto abaixo do título. */
  description?: string
  state: Loadable<T>
  /** Nome do bloco para o leitor de tela enquanto carrega ("o roteiro"). */
  loadingLabel: string
  /** Título do erro ("Não conseguimos carregar o roteiro"). */
  errorTitle: string
  link: { to: To; label: string }
  children: (data: T) => ReactNode
}

/** Bloco do painel: título (h3), conteúdo por estado e um link para a aba completa. */
export function OverviewPanel<T>({
  id,
  title,
  description,
  state,
  loadingLabel,
  errorTitle,
  link,
  children,
}: OverviewPanelProps<T>) {
  return (
    <section
      aria-labelledby={id}
      className="lift flex min-w-0 flex-col rounded-lg border border-border bg-card p-5 sm:p-6"
    >
      <h3 id={id} className="text-2xl leading-tight font-normal">
        {title}
      </h3>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}

      <div className="mt-4 flex-1">
        {state.status === 'loading' ? (
          <div aria-busy="true" className="space-y-3">
            <span className="sr-only">Carregando {loadingLabel}…</span>
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        ) : state.status === 'error' ? (
          <ErrorState
            title={errorTitle}
            error={state.error}
            onRetry={state.retry}
            className="px-4 py-5"
          />
        ) : (
          children(state.data)
        )}
      </div>

      <Link
        to={link.to}
        className="mt-3 -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-primary-ink underline-offset-4 hover:underline"
      >
        {link.label}
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </section>
  )
}
