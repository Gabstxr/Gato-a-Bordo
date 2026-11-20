import { Brand } from '@/components/brand'
import { ErrorState } from '@/components/error-state'
import { PageContainer } from '@/components/layout/page-container'
import { useDocumentTitle } from '@/hooks/use-document-title'

/**
 * Exibida quando uma rota lança exceção durante a renderização (errorElement da raiz).
 * Usa `<a href>` em vez de `<Link>` para recarregar o app do zero, saindo do estado quebrado.
 */
export function RouteErrorPage() {
  useDocumentTitle('Algo deu errado')

  return (
    <main className="min-h-svh py-10">
      <PageContainer className="max-w-2xl">
        <Brand size="lg" />
        <h1 className="mt-12 text-[2.5rem] leading-[1.05] font-light">Uma página se rasgou.</h1>
        <p className="mt-4 font-serif text-lg leading-snug text-muted-foreground italic">
          Algo inesperado aconteceu ao abrir esta tela.
        </p>
        <ErrorState
          className="mt-8"
          title="Não foi possível exibir esta página"
          description="Tente recarregar. Se o problema continuar, volte ao início."
          onRetry={() => window.location.reload()}
        />
        <a
          href="/"
          className="mt-6 inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Voltar ao início
        </a>
      </PageContainer>
    </main>
  )
}
