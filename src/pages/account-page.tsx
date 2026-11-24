import { LogOut } from 'lucide-react'
import { useState } from 'react'

import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { TripbookClient } from '@/lib/supabase'
import { useAuth } from '@/features/auth/use-auth'
import { useProfile } from '@/features/auth/use-profile'
import { useDocumentTitle } from '@/hooks/use-document-title'

/** Rota protegida: só renderiza com sessão (ver `RequireAuth`). */
export function AccountPage() {
  useDocumentTitle('Conta')
  const auth = useAuth()

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader eyebrow="Perfil" title="Conta" description="Quem você é no Tripbook." />
      {auth.status === 'signed-in' ? (
        <AccountDetails
          client={auth.client}
          userId={auth.user.id}
          email={auth.user.email ?? ''}
          onSignOut={auth.signOut}
        />
      ) : null}
    </PageContainer>
  )
}

type AccountDetailsProps = {
  client: TripbookClient
  userId: string
  email: string
  onSignOut: () => Promise<boolean>
}

function AccountDetails({ client, userId, email, onSignOut }: AccountDetailsProps) {
  const { status, profile, retry } = useProfile(client, userId)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)

  async function handleSignOut() {
    setSigningOut(true)
    setSignOutFailed(false)
    const ok = await onSignOut()
    // Com sucesso, a sessão some e a rota protegida leva à página de entrada.
    if (!ok) {
      setSignOutFailed(true)
      setSigningOut(false)
    }
  }

  return (
    <section
      aria-labelledby="account-details-title"
      aria-busy={status === 'loading'}
      className="max-w-xl"
    >
      <h2 id="account-details-title" className="eyebrow font-sans">
        Seus dados
      </h2>

      {status === 'error' ? (
        <ErrorState className="mt-4" title="Não foi possível carregar seu perfil" onRetry={retry} />
      ) : (
        <dl className="mt-4 border-t border-foreground/15">
          <div className="border-b border-border py-4">
            <dt className="text-xs text-muted-foreground">Nome de exibição</dt>
            <dd className="mt-1 font-serif text-lg">
              {status === 'loading' ? (
                <>
                  <span className="sr-only">Carregando…</span>
                  <Skeleton aria-hidden="true" className="h-6 w-40" />
                </>
              ) : (
                (profile?.displayName ?? 'Sem nome de exibição')
              )}
            </dd>
          </div>
          <div className="border-b border-border py-4">
            <dt className="text-xs text-muted-foreground">E-mail</dt>
            <dd className="mt-1 font-serif text-lg break-all">{email}</dd>
          </div>
        </dl>
      )}

      {signOutFailed ? (
        <FormAlert className="mt-6">Não foi possível sair agora. Tente de novo.</FormAlert>
      ) : null}

      <Button variant="outline" className="mt-8" onClick={handleSignOut} disabled={signingOut}>
        <LogOut aria-hidden="true" />
        {signingOut ? 'Saindo…' : 'Sair'}
      </Button>
    </section>
  )
}
