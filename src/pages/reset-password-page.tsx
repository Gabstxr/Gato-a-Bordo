import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { PageContainer } from '@/components/layout/page-container'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { AuthPageLayout } from '@/features/auth/auth-page-layout'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { PasswordChangeForm } from '@/features/auth/password-change-form'
import { useAuth } from '@/features/auth/use-auth'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Quanto esperar o evento de recuperação depois que a sessão chega pelo link. */
const RECOVERY_WAIT_MS = 4000

/**
 * Destino do link de "esqueci a senha". O Supabase troca o `code` da URL por uma sessão e avisa
 * com `PASSWORD_RECOVERY` (ver `recovering`); só então a senha nova pode ser definida sem a atual.
 * Uma sessão comum, sem o link, não libera o formulário.
 */
export function ResetPasswordPage() {
  useDocumentTitle('Nova senha')
  const auth = useAuth()
  const [done, setDone] = useState(false)
  // O `code` some da URL depois da troca; guarda se a página abriu pelo link.
  const [fromLink] = useState(() => new URLSearchParams(window.location.search).has('code'))
  const [waited, setWaited] = useState(false)

  useEffect(() => {
    if (!fromLink) return
    const timer = window.setTimeout(() => {
      setWaited(true)
    }, RECOVERY_WAIT_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [fromLink])

  if (auth.status === 'unconfigured') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <h1 className="sr-only">Nova senha</h1>
        <BackendNotConfigured />
      </PageContainer>
    )
  }

  const ready = auth.status === 'signed-in' && auth.recovering
  const checking =
    auth.status === 'loading' || (fromLink && !waited && auth.status === 'signed-in' && !ready)

  let content
  if (done) {
    content = (
      <div role="status" className="space-y-4 text-[0.9375rem]">
        <p>Senha nova salva. Use ela da próxima vez que entrar.</p>
        <Button asChild size="lg">
          <Link to="/viagens">Ir para minhas viagens</Link>
        </Button>
      </div>
    )
  } else if (ready) {
    content = (
      <PasswordChangeForm
        requireCurrent={false}
        submitLabel="Salvar senha nova"
        onSubmit={(values) => auth.setNewPassword(values.password)}
        onDone={() => {
          setDone(true)
        }}
      />
    )
  } else if (checking) {
    content = (
      <div aria-busy="true">
        <span className="sr-only">Conferindo o link…</span>
        <Skeleton className="h-12 w-full" />
        <Skeleton className="mt-5 h-12 w-full" />
      </div>
    )
  } else {
    content = (
      <div className="space-y-4 text-[0.9375rem] leading-relaxed">
        <p>
          Este link não vale mais. Ele funciona uma vez só, por pouco tempo, e precisa ser aberto no
          mesmo navegador em que você pediu.
        </p>
        <Button asChild size="lg">
          <Link to="/esqueci-senha">Pedir outro link</Link>
        </Button>
      </div>
    )
  }

  return (
    <AuthPageLayout
      eyebrow="Acesso"
      title="Nova senha"
      description="Escolha uma senha nova para entrar no Gato a Bordo."
    >
      {content}
    </AuthPageLayout>
  )
}
