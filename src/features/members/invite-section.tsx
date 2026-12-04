import { zodResolver } from '@hookform/resolvers/zod'
import { useCallback, useRef, useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'

import { ErrorState } from '@/components/error-state'
import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { PlansLink } from '@/features/billing/plans-link'
import { TRIP_TABLES } from '@/features/trips/realtime/trip-change-bus'
import { useTripTableRefresh } from '@/features/trips/realtime/use-trip-table-refresh'
import { useAsyncResource } from '@/hooks/use-async-resource'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import type { TripbookClient } from '@/lib/supabase'

import { failureMessage } from './action-messages'
import { inviteErrorMessage } from './invite-errors'
import { buildInviteLink } from './invite-link'
import { InviteLinkPanel } from './invite-link-panel'
import { createInvite, fetchPendingInvites, revokeInvite, type ActionResult } from './members-api'
import { PendingInvites } from './pending-invites'
import { ASSIGNABLE_ROLES, ROLE_HINTS, ROLE_LABELS, type AssignableRole } from './roles'

const inviteFormSchema = z.object({ role: z.enum(ASSIGNABLE_ROLES) })
type InviteFormValues = z.infer<typeof inviteFormSchema>

type InviteSectionProps = {
  client: TripbookClient
  userId: string
  tripId: string
}

/** Só para o dono: gerar link de convite e gerenciar os convites pendentes. */
export function InviteSection({ client, userId, tripId }: InviteSectionProps) {
  const load = useCallback(() => fetchPendingInvites(client, tripId), [client, tripId])
  const subscribe = useTripTableRefresh(tripId, TRIP_TABLES.members)
  const pending = useAsyncResource(`invites:${userId}:${tripId}`, load, {
    errorContext: 'members:invites',
    subscribe,
  })
  const [link, setLink] = useState<{ url: string; role: AssignableRole; inviteId: string } | null>(
    null,
  )
  const pendingHeadingRef = useRef<HTMLHeadingElement>(null)
  const focusPendingHeading = () => pendingHeadingRef.current
  useFocusOnShrink(pending.status === 'ready' ? pending.data.length : 0, focusPendingHeading)
  const [formError, setFormError] = useState<ReactNode>(null)
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<InviteFormValues>({
    resolver: zodResolver(inviteFormSchema),
    defaultValues: { role: 'editor' },
  })
  const selectedRole = useWatch({ control, name: 'role' })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await createInvite(client, tripId, values.role)
    if (result.ok) {
      setLink({
        url: buildInviteLink(window.location.origin, result.token),
        role: values.role,
        inviteId: result.inviteId,
      })
      pending.retry()
    } else {
      setLink(null)
      setFormError(
        result.code === 'unknown' ? (
          failureMessage(result.reason)
        ) : result.code === 'trip_full' ? (
          <>
            Esta viagem chegou ao limite de pessoas, contando os convites pendentes.{' '}
            <PlansLink>Ver o plano anual</PlansLink>
          </>
        ) : (
          inviteErrorMessage(result.code)
        ),
      )
    }
  })

  async function revoke(inviteId: string): Promise<ActionResult> {
    const result = await revokeInvite(client, inviteId)
    if (result.ok) {
      // O link gerado deixa de valer: não o mantém na tela.
      setLink((current) => (current?.inviteId === inviteId ? null : current))
      pending.retry()
    }
    return result
  }

  return (
    <section aria-labelledby="convidar-titulo" className="mt-14">
      <h3 id="convidar-titulo" className="text-2xl font-normal sm:text-3xl">
        Convidar
      </h3>
      <p className="mt-2 max-w-lg text-[0.9375rem] leading-relaxed text-muted-foreground">
        Crie um link e mande para quem vai junto. Cada link é de uma pessoa.
      </p>

      <form noValidate onSubmit={submit} className="mt-6 flex max-w-lg flex-col gap-5">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <FormField
          id="convite-papel"
          label="Papel de quem vai entrar"
          hint={ROLE_HINTS[selectedRole]}
          error={errors.role?.message}
        >
          {(control) => (
            <NativeSelect {...control} {...register('role')}>
              {ASSIGNABLE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <Button type="submit" disabled={isSubmitting} className="self-start">
          {isSubmitting ? 'Gerando…' : 'Gerar link de convite'}
        </Button>
      </form>

      {link ? (
        <InviteLinkPanel
          key={link.url}
          url={link.url}
          role={link.role}
          onDismiss={() => {
            setLink(null)
          }}
        />
      ) : null}

      <div className="mt-10" aria-busy={pending.status === 'loading'}>
        <h4 ref={pendingHeadingRef} tabIndex={-1} className="eyebrow font-sans outline-none">
          Convites pendentes
        </h4>
        <div className="mt-4">
          {pending.status === 'loading' ? (
            <>
              <span className="sr-only">Carregando convites…</span>
              <Skeleton className="h-16 w-full" />
            </>
          ) : pending.status === 'error' ? (
            <ErrorState title="Não conseguimos carregar os convites" onRetry={pending.retry} />
          ) : pending.data.length === 0 ? (
            <p className="border-y border-border py-5 text-sm text-muted-foreground">
              Nenhum convite esperando.
            </p>
          ) : (
            <PendingInvites
              invites={pending.data}
              onRevoke={revoke}
              returnFocusTo={focusPendingHeading}
            />
          )}
        </div>
      </div>
    </section>
  )
}
