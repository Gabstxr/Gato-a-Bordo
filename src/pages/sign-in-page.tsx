import { Link, Navigate, useSearchParams } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthPageLayout } from '@/features/auth/auth-page-layout'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { GoogleSignIn } from '@/features/auth/google-sign-in'
import { SignInForm } from '@/features/auth/sign-in-form'
import { useAuth } from '@/features/auth/use-auth'
import { resolvePostAuthDestination } from '@/features/members/pending-invite'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { getSafeRedirect, REDIRECT_PARAM } from '@/lib/safe-redirect'

export function SignInPage() {
  useDocumentTitle('Entrar')
  const auth = useAuth()
  const [searchParams] = useSearchParams()
  const rawDestination = searchParams.get(REDIRECT_PARAM)
  const destination = getSafeRedirect(rawDestination)

  // Sem `para` explícito, um convite pendente leva de volta a /convite (sem token na URL).
  if (auth.status === 'signed-in') {
    return <Navigate to={resolvePostAuthDestination(rawDestination)} replace />
  }

  if (auth.status === 'unconfigured') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <h1 className="sr-only">Entrar</h1>
        <BackendNotConfigured />
      </PageContainer>
    )
  }

  const signUpHref = rawDestination
    ? `/criar-conta?${REDIRECT_PARAM}=${encodeURIComponent(destination)}`
    : '/criar-conta'

  return (
    <AuthPageLayout
      eyebrow="Acesso"
      title="Entrar"
      description="Abra seu caderno e continue de onde parou."
      footer={
        <p>
          Ainda não tem conta?{' '}
          <Link
            to={signUpHref}
            className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
          >
            Criar conta
          </Link>
        </p>
      }
    >
      {auth.status === 'loading' ? (
        <div aria-busy="true">
          <span className="sr-only">Verificando sua sessão…</span>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="mt-5 h-12 w-full" />
        </div>
      ) : (
        <>
          <GoogleSignIn
            label="Entrar com o Google"
            onSignIn={() => auth.signInWithGoogle(rawDestination)}
            callbackError={auth.callbackError}
          />
          <div className="mt-5">
            <SignInForm onSubmit={auth.signIn} />
          </div>
          <p className="mt-3 text-sm">
            <Link
              to="/esqueci-senha"
              className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
            >
              Esqueci a senha
            </Link>
          </p>
        </>
      )}
    </AuthPageLayout>
  )
}
