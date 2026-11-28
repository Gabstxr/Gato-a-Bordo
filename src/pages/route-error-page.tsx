import { useEffect } from 'react'
import { useRouteError } from 'react-router'

import { Brand } from '@/components/brand'
import { ErrorState } from '@/components/error-state'
import { PageContainer } from '@/components/layout/page-container'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { isChunkLoadError } from '@/lib/chunk-error'
import { reportError } from '@/lib/report-error'

/**
 * Exibida quando uma rota lança exceção durante a renderização (errorElement da raiz).
 * Usa `<a href>` em vez de `<Link>` para recarregar o app do zero, saindo do estado quebrado.
 */
export function RouteErrorPage() {
  useDocumentTitle('Algo deu errado')
  const error = useRouteError()
  const chunk = isChunkLoadError(error)
  useEffect(() => {
    reportError(error, chunk ? 'route:chunk' : 'route')
  }, [error, chunk])

  return (
    <main className="min-h-svh py-10">
      <PageContainer className="max-w-2xl">
        <Brand size="lg" />
        <h1 className="mt-12 text-[2.5rem] leading-[1.05]">Uma página se rasgou.</h1>
        <p className="mt-4 font-serif text-lg leading-snug text-muted-foreground italic">
          Algo inesperado aconteceu ao abrir esta tela.
        </p>
        <ErrorState
          className="mt-8"
          title="Não conseguimos exibir esta página"
          description={
            chunk
              ? 'O app foi atualizado. Recarregue para continuar.'
              : 'Tente recarregar. Se o problema continuar, volte ao início.'
          }
          onRetry={() => window.location.reload()}
        />
        <a
          href="/"
          className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-primary-ink underline-offset-4 hover:underline"
        >
          Voltar ao início
        </a>
      </PageContainer>
    </main>
  )
}
