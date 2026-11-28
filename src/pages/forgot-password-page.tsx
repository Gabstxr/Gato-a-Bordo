import { Link } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { AuthPageLayout } from '@/features/auth/auth-page-layout'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { ForgotPasswordForm } from '@/features/auth/forgot-password-form'
import { useAuth } from '@/features/auth/use-auth'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** "Esqueci a senha": pede o e-mail e envia o link para `/redefinir-senha`. */
export function ForgotPasswordPage() {
  useDocumentTitle('Esqueci a senha')
  const auth = useAuth()

  if (auth.status === 'unconfigured') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <h1 className="sr-only">Esqueci a senha</h1>
        <BackendNotConfigured />
      </PageContainer>
    )
  }

  return (
    <AuthPageLayout
      eyebrow="Acesso"
      title="Esqueci a senha"
      description="Digite seu e-mail e enviamos um link para criar uma senha nova."
      footer={
        <p>
          Lembrou?{' '}
          <Link
            to="/entrar"
            className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
          >
            Entrar
          </Link>
        </p>
      }
    >
      <ForgotPasswordForm onSubmit={auth.requestPasswordReset} />
    </AuthPageLayout>
  )
}
