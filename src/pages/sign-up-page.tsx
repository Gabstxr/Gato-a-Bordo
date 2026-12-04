import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { PageContainer } from '@/components/layout/page-container'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthPageLayout } from '@/features/auth/auth-page-layout'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { GoogleSignIn } from '@/features/auth/google-sign-in'
import { SignUpForm } from '@/features/auth/sign-up-form'
import { useAuth } from '@/features/auth/use-auth'
import { resolvePostAuthDestination } from '@/features/members/pending-invite'
import { useDocumentTitle } from '@/hooks/use-document-title'
import { getSafeRedirect, REDIRECT_PARAM } from '@/lib/safe-redirect'

export function SignUpPage() {
  useDocumentTitle('Criar conta')
  const auth = useAuth()
  const [searchParams] = useSearchParams()
  const rawDestination = searchParams.get(REDIRECT_PARAM)
  const destination = getSafeRedirect(rawDestination)
  const [pendingEmail, setPendingEmail] = useState<string | null>(null)

  // Sem `para` explícito, um convite pendente leva de volta a /convite (sem token na URL).
  if (auth.status === 'signed-in') {
    return <Navigate to={resolvePostAuthDestination(rawDestination)} replace />
  }

  if (auth.status === 'unconfigured') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <h1 className="sr-only">Criar conta</h1>
        <BackendNotConfigured />
      </PageContainer>
    )
  }

  const signInHref = rawDestination
    ? `/entrar?${REDIRECT_PARAM}=${encodeURIComponent(destination)}`
    : '/entrar'

  if (pendingEmail) {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <p className="eyebrow">Quase lá</p>
        <h1 className="mt-3 text-[2.5rem] leading-[1.05] sm:text-[3.25rem]">Conta criada</h1>
        <EmptyState
          className="mt-8"
          icon={MailCheck}
          title="Confira seu e-mail para confirmar a conta"
          description={
            <p>
              Enviamos um link de confirmação para <strong>{pendingEmail}</strong>. Depois de
              confirmar, é só entrar. Se não encontrar a mensagem, olhe também a caixa de spam.
            </p>
          }
          action={
            <Button asChild>
              <Link to={signInHref}>Ir para Entrar</Link>
            </Button>
          }
        />
      </PageContainer>
    )
  }

  return (
    <AuthPageLayout
      eyebrow="Primeira página"
      title="Criar conta"
      description="Comece seu caderno de viagens, só ou com companhia."
      footer={
        <>
          <p>
            Já tem conta?{' '}
            <Link
              to={signInHref}
              className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
            >
              Entrar
            </Link>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Ao criar a conta, você concorda com a{' '}
            <Link
              to="/privacidade"
              className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
            >
              Política de privacidade
            </Link>
            .
          </p>
        </>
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
            label="Continuar com o Google"
            onSignIn={() => auth.signInWithGoogle(rawDestination)}
            callbackError={auth.callbackError}
          />
          <div className="mt-5">
            <SignUpForm onSubmit={auth.signUp} onNeedsConfirmation={setPendingEmail} />
          </div>
        </>
      )}
    </AuthPageLayout>
  )
}
