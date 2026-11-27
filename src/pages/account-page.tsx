import { LogOut } from 'lucide-react'
import { useState } from 'react'

import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { isThemePreference, type ThemePreference } from '@/features/theme/theme'
import { useTheme } from '@/features/theme/use-theme'
import type { TripbookClient } from '@/lib/supabase'
import { useAuth } from '@/features/auth/use-auth'
import { useProfile } from '@/features/auth/use-profile'
import { useDocumentTitle } from '@/hooks/use-document-title'

const APPEARANCE_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'Seguir o sistema' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
]

/** Escolha de aparência; é a única forma de voltar a "seguir o sistema" depois de usar o botão. */
function AppearanceSetting() {
  const { preference, setPreference } = useTheme()
  return (
    <div className="mt-8 max-w-xs">
      <Label htmlFor="appearance">Aparência</Label>
      <NativeSelect
        id="appearance"
        className="mt-2"
        value={preference}
        onChange={(event) => {
          const { value } = event.target
          if (isThemePreference(value)) setPreference(value)
        }}
      >
        {APPEARANCE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  )
}

/** Rota protegida: só renderiza com sessão (ver `RequireAuth`). */
export function AccountPage() {
  useDocumentTitle('Conta')
  const auth = useAuth()

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader eyebrow="Perfil" title="Conta" description="Quem você é no Gato a Bordo." />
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

      <AppearanceSetting />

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
