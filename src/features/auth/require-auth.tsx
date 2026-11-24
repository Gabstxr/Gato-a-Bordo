import { Navigate, Outlet, useLocation } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { Skeleton } from '@/components/ui/skeleton'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { buildSignInPath } from '@/lib/safe-redirect'

import { BackendNotConfigured } from './backend-not-configured'
import { useAuth } from './use-auth'

/**
 * Rota protegida: exige sessão. Sem sessão, leva a `/entrar?para=<caminho atual>`;
 * sem backend configurado, explica o motivo em vez de redirecionar.
 */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <PageContainer className="pt-12" aria-busy="true">
        <span className="sr-only">Verificando sua sessão…</span>
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-4 h-12 w-2/3" />
        <Skeleton className="mt-8 h-48 w-full" />
      </PageContainer>
    )
  }

  if (status === 'unconfigured') return <BackendNotConfiguredPage />

  if (status === 'signed-out') {
    // Um hash com tokens de autenticação nunca vai para o parâmetro `para`.
    const hash = location.hash.includes('access_token') ? '' : location.hash
    const destination = `${location.pathname}${location.search}${hash}`
    return <Navigate to={buildSignInPath(destination)} replace />
  }

  return <Outlet />
}

/** Página inteira sem backend: o aviso é o conteúdo principal, então leva o h1 e o título da aba. */
function BackendNotConfiguredPage() {
  useDocumentTitle('Backend não configurado')

  return (
    <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
      <BackendNotConfigured headingLevel="h1" />
    </PageContainer>
  )
}
