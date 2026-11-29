import { KeyRound, LogOut, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { isThemePreference, type ThemePreference } from '@/features/theme/theme'
import { useTheme } from '@/features/theme/use-theme'
import type { TripbookClient } from '@/lib/supabase'
import type { ChangePasswordInput, AuthActionResult } from '@/features/auth/auth-context'
import { ACCOUNT_DELETED_STATE } from '@/features/auth/account-deleted'
import { PasswordChangeForm } from '@/features/auth/password-change-form'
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

/** Alterar senha: fechado por padrão; pede a senha atual antes de trocar. */
function PasswordSetting({
  onChangePassword,
}: {
  onChangePassword: (input: ChangePasswordInput) => Promise<AuthActionResult>
}) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)

  return (
    <section aria-labelledby="account-password-title" className="mt-10 max-w-md">
      <h2 id="account-password-title" className="eyebrow font-sans">
        Senha
      </h2>
      {saved ? (
        <p role="status" className="mt-3 text-[0.9375rem]">
          Senha alterada.
        </p>
      ) : null}
      {open ? (
        <div className="mt-4">
          <PasswordChangeForm
            requireCurrent
            submitLabel="Salvar senha nova"
            onSubmit={(values) =>
              onChangePassword({
                currentPassword: values.currentPassword,
                newPassword: values.password,
              })
            }
            onDone={() => {
              setOpen(false)
              setSaved(true)
            }}
          />
          <Button
            type="button"
            variant="ghost"
            className="mt-2"
            onClick={() => {
              setOpen(false)
            }}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          onClick={() => {
            setSaved(false)
            setOpen(true)
          }}
        >
          <KeyRound aria-hidden="true" />
          Alterar senha
        </Button>
      )}
    </section>
  )
}

/**
 * Excluir conta: fechado por padrão; pede a senha atual (conferida no servidor). Com
 * sucesso, a sessão já saiu e a pessoa vai para o Início com o aviso.
 */
function DeleteAccountSetting({
  onDeleteAccount,
}: {
  onDeleteAccount: (currentPassword: string) => Promise<AuthActionResult>
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  function close() {
    setOpen(false)
    setPassword('')
    setFieldError(null)
    setFormError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (deleting) return
    setFormError(null)
    if (password.length === 0) {
      setFieldError('Digite sua senha atual.')
      return
    }
    setFieldError(null)
    setDeleting(true)
    const result = await onDeleteAccount(password)
    if (result.ok) {
      void navigate('/', { replace: true, state: ACCOUNT_DELETED_STATE })
      return
    }
    setFormError(result.message)
    setDeleting(false)
  }

  return (
    <section
      aria-labelledby="account-delete-title"
      className="mt-12 max-w-md border-t border-border pt-8"
    >
      <h2 id="account-delete-title" className="eyebrow font-sans">
        Excluir conta
      </h2>
      <p className="mt-3 text-[0.9375rem] leading-relaxed">
        Seu login e seus dados pessoais são apagados, e não dá para desfazer.
      </p>
      {open ? (
        <form noValidate onSubmit={handleSubmit} className="mt-4 flex flex-col gap-5">
          <ul className="list-disc space-y-1 pl-5 text-[0.9375rem] leading-relaxed">
            <li>Viagens só suas são apagadas, com despesas, lugares, roteiro, diário e fotos.</li>
            <li>
              Viagens com outras pessoas continuam com elas. Se você criou a viagem, ela passa para
              quem entrou primeiro (editor antes de quem só vê).
            </li>
            <li>
              Onde você tem despesas ou acertos, seu nome vira “Conta excluída”, para as contas dos
              outros não mudarem.
            </li>
          </ul>
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <FormField
            id="excluir-senha"
            label="Senha atual"
            hint="Para confirmar que é você."
            error={fieldError ?? undefined}
          >
            {(control) => (
              <Input
                {...control}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                }}
              />
            )}
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              size="lg"
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80"
            >
              <Trash2 aria-hidden="true" />
              {deleting ? 'Excluindo…' : 'Excluir minha conta'}
            </Button>
            <Button type="button" variant="ghost" size="lg" disabled={deleting} onClick={close}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          onClick={() => {
            setOpen(true)
          }}
        >
          <Trash2 aria-hidden="true" />
          Excluir minha conta…
        </Button>
      )}
    </section>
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
          onChangePassword={auth.changePassword}
          onDeleteAccount={auth.deleteAccount}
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
  onChangePassword: (input: ChangePasswordInput) => Promise<AuthActionResult>
  onDeleteAccount: (currentPassword: string) => Promise<AuthActionResult>
}

function AccountDetails({
  client,
  userId,
  email,
  onSignOut,
  onChangePassword,
  onDeleteAccount,
}: AccountDetailsProps) {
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
        <ErrorState className="mt-4" title="Não conseguimos carregar seu perfil" onRetry={retry} />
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

      <PasswordSetting onChangePassword={onChangePassword} />

      {signOutFailed ? (
        <FormAlert className="mt-6">Não conseguimos sair agora. Tente de novo.</FormAlert>
      ) : null}

      <Button variant="outline" className="mt-8" onClick={handleSignOut} disabled={signingOut}>
        <LogOut aria-hidden="true" />
        {signingOut ? 'Saindo…' : 'Sair'}
      </Button>

      <DeleteAccountSetting onDeleteAccount={onDeleteAccount} />
    </section>
  )
}
