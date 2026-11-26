import { ArrowRight, LinkIcon, LogIn } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { PageContainer } from '@/components/layout/page-container'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BackendNotConfigured } from '@/features/auth/backend-not-configured'
import { useAuth } from '@/features/auth/use-auth'
import { failureMessage } from '@/features/members/action-messages'
import {
  inviteErrorMessage,
  isTerminalInviteError,
  type InviteErrorKey,
} from '@/features/members/invite-errors'
import { INVITE_PATH, readInviteToken } from '@/features/members/invite-link'
import { InvitePreviewCard } from '@/features/members/invite-preview-card'
import { acceptInvite, previewInvite, type InvitePreview } from '@/features/members/members-api'
import {
  clearPendingInvite,
  readPendingInvite,
  savePendingInvite,
} from '@/features/members/pending-invite'
import { notifyTripsChanged } from '@/features/trips/trips-events'
import { useAsyncResource } from '@/hooks/use-async-resource'
import { useDocumentTitle } from '@/hooks/use-document-title'
import type { FailureReason } from '@/lib/request-failure'
import { buildSignInPath, REDIRECT_PARAM } from '@/lib/safe-redirect'
import type { TripbookClient } from '@/lib/supabase'

/** Chave de erro correspondente a um status de convite que não serve mais. */
function statusToErrorKey(status: InvitePreview['status']): InviteErrorKey {
  switch (status) {
    case 'expired':
      return 'invite_expired'
    case 'revoked':
      return 'invite_revoked'
    case 'used':
      return 'invite_used'
    case 'valid':
      return 'unknown'
  }
}

/**
 * Rota `/convite#<token>`, fora do `RequireAuth` de propósito: o token nunca pode ir para a
 * query de /entrar. O token é guardado em estado e o hash sai da barra de endereço assim que a
 * página abre. Deslogado, o token fica no localStorage (convite pendente, 1 h) e os links de
 * entrar/criar conta apontam só para /convite. Ele nunca vai para document.title, logs ou
 * reportError.
 */
export function InvitePage() {
  const auth = useAuth()
  useDocumentTitle(auth.status === 'unconfigured' ? 'Backend não configurado' : 'Convite')
  const location = useLocation()
  const navigate = useNavigate()
  const [seen, setSeen] = useState(() => ({
    hash: location.hash,
    token: readInviteToken(location.hash),
  }))
  // Novo hash (outro link colado na mesma aba): troca o convite. Hash vazio (limpo por nós): mantém.
  if (location.hash !== '' && location.hash !== seen.hash) {
    setSeen({ hash: location.hash, token: readInviteToken(location.hash) })
  }
  // Convite guardado antes de entrar (ex.: voltando do login ou do e-mail de confirmação).
  const [pendingToken] = useState(() => readPendingInvite())
  const token = seen.hash !== '' ? seen.token : pendingToken

  // O token sai da barra de endereço e do histórico já na abertura.
  useEffect(() => {
    if (location.hash === '') return
    void navigate({ pathname: location.pathname, search: location.search }, { replace: true })
  }, [location.hash, location.pathname, location.search, navigate])

  const hashToken = seen.token
  const signedOut = auth.status === 'signed-out'
  useEffect(() => {
    if (signedOut && hashToken !== null) savePendingInvite(hashToken)
  }, [signedOut, hashToken])

  if (auth.status === 'loading') {
    return (
      <PageContainer className="pt-12" aria-busy="true">
        <span className="sr-only">Verificando sua sessão…</span>
        <Skeleton className="h-4 w-28" />
        <Skeleton className="mt-4 h-12 w-2/3" />
        <Skeleton className="mt-8 h-48 w-full max-w-xl" />
      </PageContainer>
    )
  }

  if (auth.status === 'unconfigured') {
    return (
      <PageContainer className="pt-8 pb-16 sm:pt-12 lg:pt-16">
        <BackendNotConfigured headingLevel="h1" />
      </PageContainer>
    )
  }

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <PageHeader
        eyebrow="Convite"
        title="Uma viagem espera por você"
        description="Alguém do grupo chamou você para fazer parte desta viagem."
      />
      {token === null ? (
        <InvalidLink />
      ) : auth.status === 'signed-out' ? (
        <SignedOutInvite />
      ) : (
        <InviteContent client={auth.client} userId={auth.user.id} token={token} />
      )}
    </PageContainer>
  )
}

/** Deslogado: os links levam a /entrar e /criar-conta com `para=/convite`, nunca com o token. */
function SignedOutInvite() {
  return (
    <EmptyState
      icon={LogIn}
      illustration="gato-passaporte"
      headingLevel="h2"
      title="Entre ou crie uma conta para aceitar o convite"
      description={
        <p>
          Guardamos o convite por até 1 hora neste navegador. Depois de entrar, você volta aqui para
          aceitar.
        </p>
      }
      action={
        <>
          <Button asChild>
            <Link to={buildSignInPath(INVITE_PATH)}>Entrar</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to={`/criar-conta?${REDIRECT_PARAM}=${encodeURIComponent(INVITE_PATH)}`}>
              Criar conta
            </Link>
          </Button>
        </>
      }
    />
  )
}

function InvalidLink() {
  return (
    <EmptyState
      icon={LinkIcon}
      headingLevel="h2"
      title="Link de convite inválido"
      description={
        <p>
          Este endereço não traz um convite completo. Peça um novo link a quem convidou você e abra
          o endereço inteiro.
        </p>
      }
      action={
        <Button asChild variant="outline">
          <Link to="/viagens">Ir para Viagens</Link>
        </Button>
      }
    />
  )
}

type AcceptFailure = { key: InviteErrorKey; reason: FailureReason }

type ContentProps = { client: TripbookClient; userId: string; token: string }

function InviteContent({ client, userId, token }: ContentProps) {
  const navigate = useNavigate()
  const load = useCallback(() => previewInvite(client, token), [client, token])
  const preview = useAsyncResource(`invite:${userId}:${token}`, load, {
    errorContext: 'members:invite',
  })
  const [submitting, setSubmitting] = useState(false)
  const [failure, setFailure] = useState<AcceptFailure | null>(null)
  const inFlight = useRef(false)

  const invite = preview.status === 'ready' && preview.data.ok ? preview.data.invite : null
  const settled = preview.status === 'ready' && preview.data.ok
  const terminalKey: InviteErrorKey | null =
    failure && isTerminalInviteError(failure.key)
      ? failure.key
      : settled && invite === null
        ? 'invite_not_found'
        : invite && invite.status !== 'valid'
          ? statusToErrorKey(invite.status)
          : null
  const alreadyMember = invite?.alreadyMember === true || terminalKey === 'already_member'
  const tokenIsDead = settled && (terminalKey !== null || alreadyMember)

  // Convite que não serve mais (expirado, revogado, usado, inexistente ou já membro): esquece o pendente.
  useEffect(() => {
    if (tokenIsDead) clearPendingInvite()
  }, [tokenIsDead])

  async function accept() {
    if (inFlight.current) return
    inFlight.current = true
    setSubmitting(true)
    setFailure(null)
    const result = await acceptInvite(client, token)
    if (result.ok) {
      clearPendingInvite()
      notifyTripsChanged()
      // replace: a entrada de /convite deixa de existir no histórico.
      void navigate(`/viagens/${result.tripId}`, { replace: true })
      return
    }
    inFlight.current = false
    setSubmitting(false)
    setFailure({ key: result.code, reason: result.reason })
  }

  if (preview.status === 'loading') {
    return (
      <div aria-busy="true">
        <span className="sr-only">Abrindo o convite…</span>
        <Skeleton className="h-64 w-full max-w-xl" />
      </div>
    )
  }
  if (preview.status === 'error' || !preview.data.ok) {
    const network =
      preview.status === 'ready' && !preview.data.ok && preview.data.reason === 'network'
    return (
      <ErrorState
        title="Não foi possível abrir o convite"
        description={network ? failureMessage('network') : undefined}
        onRetry={preview.retry}
      />
    )
  }

  if (alreadyMember) {
    const tripLink = invite?.trip ? `/viagens/${invite.trip.id}` : '/viagens'
    return (
      <EmptyState
        headingLevel="h2"
        title="Você já faz parte desta viagem"
        description={<p>{inviteErrorMessage('already_member')} Não é preciso usar este convite.</p>}
        action={
          <Button asChild>
            <Link to={tripLink}>
              {invite?.trip ? `Abrir ${invite.trip.title}` : 'Ir para Viagens'}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        }
      />
    )
  }

  if (terminalKey !== null) {
    return (
      <EmptyState
        icon={LinkIcon}
        headingLevel="h2"
        title="Este convite não pode ser usado"
        description={<p>{inviteErrorMessage(terminalKey)}</p>}
        action={
          <Button asChild variant="outline">
            <Link to="/viagens">Ir para Viagens</Link>
          </Button>
        }
      />
    )
  }

  if (!invite?.trip) return <InvalidLink />

  const errorMessage = failure
    ? failure.key === 'unknown'
      ? failureMessage(failure.reason)
      : inviteErrorMessage(failure.key)
    : null

  return (
    <InvitePreviewCard
      invite={invite}
      trip={invite.trip}
      submitting={submitting}
      error={errorMessage}
      onAccept={() => void accept()}
    />
  )
}
