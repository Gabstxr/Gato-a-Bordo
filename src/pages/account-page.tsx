import { KeyRound, LogOut, Trash2 } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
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
import { billingUrl } from '@/features/billing/billing-url'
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
    <SettingRow
      title={<Label htmlFor="appearance">Aparência</Label>}
      description="Claro, escuro ou o mesmo do seu aparelho."
      control={
        <NativeSelect
          id="appearance"
          className="sm:w-48"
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
      }
    />
  )
}

/**
 * Conta que só entra pelo Google (sem login por e-mail e senha). Criar a senha por "Esqueci a
 * senha" não muda `providers`, então não dá para saber se ela já criou: o aviso pergunta.
 */
function signsInOnlyWithGoogle(user: User): boolean {
  const providers: unknown = user.app_metadata.providers
  return Array.isArray(providers) && providers.includes('google') && !providers.includes('email')
}

/** Alterar e excluir pedem a senha atual; aqui a pessoa do Google descobre como criar uma. */
function CreatePasswordNotice() {
  return (
    <p>
      Você entra pelo Google e ainda não tem senha?{' '}
      <Link
        to="/esqueci-senha"
        className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
      >
        Criar uma senha
      </Link>
    </p>
  )
}

/** Alterar senha: fechado por padrão; pede a senha atual antes de trocar. */
function PasswordSetting({
  googleOnly,
  onChangePassword,
}: {
  googleOnly: boolean
  onChangePassword: (input: ChangePasswordInput) => Promise<AuthActionResult>
}) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)

  return (
    <SettingRow
      title="Senha"
      description={
        saved ? (
          <p role="status">Senha alterada.</p>
        ) : (
          <>
            <p>Para trocar, pedimos a senha atual.</p>
            {googleOnly ? <CreatePasswordNotice /> : null}
          </>
        )
      }
      control={
        open ? null : (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSaved(false)
              setOpen(true)
            }}
          >
            <KeyRound aria-hidden="true" />
            Alterar senha
          </Button>
        )
      }
    >
      {open ? (
        <div className="mt-5 max-w-md">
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
      ) : null}
    </SettingRow>
  )
}

/**
 * Excluir conta: fechado por padrão; pede a senha atual (conferida no servidor). Com
 * sucesso, a sessão já saiu e a pessoa vai para o Início com o aviso.
 */
function DeleteAccountSetting({
  googleOnly,
  onDeleteAccount,
}: {
  googleOnly: boolean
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
      className="mt-12 rounded-xl border border-destructive/40 p-5 sm:p-6"
    >
      <h2 id="account-delete-title" className="eyebrow font-sans">
        Excluir conta
      </h2>
      <p className="mt-3 max-w-md text-[0.9375rem] leading-relaxed">
        Seu login e seus dados pessoais são apagados, e não dá para desfazer.
      </p>
      {open ? (
        <form noValidate onSubmit={handleSubmit} className="mt-4 flex max-w-md flex-col gap-5">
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
            {billingUrl() === null ? null : (
              <li>
                Se você assina o plano anual, a renovação é cancelada e o tempo que falta se perde.
              </li>
            )}
          </ul>
          {formError ? <FormAlert>{formError}</FormAlert> : null}
          <FormField
            id="excluir-senha"
            label="Senha atual"
            hint="Para confirmar que é você."
            error={fieldError ?? undefined}
          >
            {(control) => (
              <PasswordInput
                {...control}
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                }}
              />
            )}
          </FormField>
          {googleOnly ? (
            <div className="text-sm leading-relaxed">
              <CreatePasswordNotice />
            </div>
          ) : null}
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
          googleOnly={signsInOnlyWithGoogle(auth.user)}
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
  googleOnly: boolean
  onSignOut: () => Promise<boolean>
  onChangePassword: (input: ChangePasswordInput) => Promise<AuthActionResult>
  onDeleteAccount: (currentPassword: string) => Promise<AuthActionResult>
}

/** Iniciais do nome (primeira e última palavra), para o selo do perfil. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0]?.[0] ?? ''
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

function AccountDetails({
  client,
  userId,
  email,
  googleOnly,
  onSignOut,
  onChangePassword,
  onDeleteAccount,
}: AccountDetailsProps) {
  const { status, profile, retry } = useProfile(client, userId)
  const name = profile?.displayName ?? null

  return (
    <div className="max-w-2xl">
      <section aria-labelledby="account-details-title" aria-busy={status === 'loading'}>
        <h2 id="account-details-title" className="sr-only">
          Seus dados
        </h2>
        {status === 'error' ? (
          <ErrorState title="Não conseguimos carregar seu perfil" onRetry={retry} />
        ) : (
          <div className="flex items-center gap-5 rounded-xl border border-border bg-card p-5 sm:p-6">
            <span
              aria-hidden="true"
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft font-serif text-2xl text-primary-ink sm:size-16"
            >
              {name ? initialsOf(name) : null}
            </span>
            <dl className="min-w-0">
              <dt className="sr-only">Nome de exibição</dt>
              <dd className="font-serif text-2xl leading-tight sm:text-[1.75rem]">
                {status === 'loading' ? (
                  <>
                    <span className="sr-only">Carregando…</span>
                    <Skeleton aria-hidden="true" className="h-7 w-44" />
                  </>
                ) : (
                  (name ?? 'Sem nome de exibição')
                )}
              </dd>
              <dt className="sr-only">E-mail</dt>
              <dd className="mt-1 font-mono text-sm break-all text-muted-foreground">{email}</dd>
            </dl>
          </div>
        )}
      </section>

      <SettingsGroup id="account-preferences-title" title="Preferências">
        <AppearanceSetting />
      </SettingsGroup>

      {billingUrl() === null ? null : (
        <SettingsGroup id="account-plan-title" title="Plano">
          <SettingRow
            title="Plano anual"
            description="Viagens com mais de 6 pessoas, sua assinatura e pagamentos."
            control={
              <Button asChild variant="outline">
                <Link to="/planos">Ver plano</Link>
              </Button>
            }
          />
        </SettingsGroup>
      )}

      <SettingsGroup id="account-security-title" title="Segurança">
        <PasswordSetting googleOnly={googleOnly} onChangePassword={onChangePassword} />
        <SignOutSetting onSignOut={onSignOut} />
      </SettingsGroup>

      <DeleteAccountSetting googleOnly={googleOnly} onDeleteAccount={onDeleteAccount} />

      <p className="text-sm text-muted-foreground">
        Como cuidamos dos seus dados:{' '}
        <Link
          to="/privacidade"
          className="inline-flex min-h-11 items-center font-medium text-primary-ink underline-offset-4 hover:underline"
        >
          Política de privacidade
        </Link>
      </p>
    </div>
  )
}

/** Grupo de ajustes: rótulo e linhas separadas por fios. */
function SettingsGroup({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="eyebrow font-sans">
        {title}
      </h2>
      <div className="mt-3 divide-y divide-border border-y border-border">{children}</div>
    </section>
  )
}

/** Linha de ajuste: título e explicação à esquerda, controle à direita (embaixo no celular). */
function SettingRow({
  title,
  titleId,
  description,
  control,
  children,
}: {
  title: ReactNode
  titleId?: string
  description: ReactNode
  control?: ReactNode
  /** Conteúdo que abre embaixo da linha (ex.: formulário). */
  children?: ReactNode
}) {
  return (
    <div className="py-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <h3 id={titleId} className="font-sans text-base font-medium">
            {title}
          </h3>
          <div className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</div>
        </div>
        {control ? <div className="shrink-0">{control}</div> : null}
      </div>
      {children}
    </div>
  )
}

/** Sair: pede confirmação antes de encerrar a sessão neste aparelho. */
function SignOutSetting({ onSignOut }: { onSignOut: () => Promise<boolean> }) {
  const [confirming, setConfirming] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleConfirm() {
    setSigningOut(true)
    setFailed(false)
    const ok = await onSignOut()
    // Com sucesso, a sessão some e a rota protegida leva à página de entrada.
    if (!ok) {
      setFailed(true)
      setSigningOut(false)
    }
  }

  return (
    <SettingRow
      title="Sair"
      description="Encerra a sessão neste aparelho. Para voltar, é só entrar de novo."
      control={
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFailed(false)
            setConfirming(true)
          }}
        >
          <LogOut aria-hidden="true" />
          Sair
        </Button>
      }
    >
      {confirming ? (
        <ConfirmDialog
          title="Sair da sua conta?"
          description={<p>Você vai sair neste aparelho. Para voltar, é só entrar de novo.</p>}
          confirmLabel="Sim, sair"
          pending={signingOut}
          error={failed ? 'Não conseguimos sair agora. Tente de novo.' : null}
          onConfirm={() => void handleConfirm()}
          onClose={() => {
            setConfirming(false)
            setFailed(false)
          }}
        />
      ) : null}
    </SettingRow>
  )
}
