import { useRef } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'

import type { ActionResult, Member } from './members-api'
import {
  ASSIGNABLE_ROLES,
  isAssignableRole,
  ROLE_HINTS,
  ROLE_LABELS,
  type AssignableRole,
} from './roles'
import { useConfirmAction } from './use-confirm-action'

type MemberListProps = {
  members: readonly Member[]
  currentUserId: string
  /** O dono pode mudar papéis e remover pessoas. */
  canManage: boolean
  onChangeRole: (userId: string, role: AssignableRole) => Promise<ActionResult>
  onRemove: (userId: string) => Promise<ActionResult>
}

type Pending =
  { kind: 'role'; member: Member; role: AssignableRole } | { kind: 'remove'; member: Member }

/** Lista de pessoas em forma de caderno: linhas finas, nomes serifados, papel em etiqueta. */
export function MemberList({
  members,
  currentUserId,
  canManage,
  onChangeRole,
  onRemove,
}: MemberListProps) {
  const action = useConfirmAction<Pending>((pending) =>
    pending.kind === 'role'
      ? onChangeRole(pending.member.userId, pending.role)
      : onRemove(pending.member.userId),
  )
  const target = action.target
  const listRef = useRef<HTMLUListElement>(null)
  const focusList = () => listRef.current
  // Depois de remover alguém, o botão que tinha o foco some: o foco vai para a lista.
  useFocusOnShrink(members.length, focusList)

  return (
    <>
      <ul
        ref={listRef}
        tabIndex={-1}
        aria-label="Pessoas da viagem"
        className="border-t border-foreground/15 outline-none"
      >
        {members.map((member) => {
          const isMe = member.userId === currentUserId
          const controllable = canManage && member.role !== 'owner'
          const selectId = `papel-${member.userId}`
          return (
            <li
              key={member.userId}
              className="grid gap-4 border-b border-border py-5 sm:grid-cols-[1fr_auto] sm:items-center"
            >
              <div className="flex min-w-0 items-center gap-4">
                <span
                  aria-hidden="true"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-background font-serif text-lg text-primary-ink"
                >
                  {member.displayName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="font-serif text-xl leading-tight break-words">
                    {member.displayName}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant={member.role === 'owner' ? 'default' : 'secondary'}>
                      {ROLE_LABELS[member.role]}
                    </Badge>
                    {isMe ? <Badge variant="outline">você</Badge> : null}
                  </p>
                </div>
              </div>

              {controllable ? (
                <div className="flex flex-wrap items-center gap-3">
                  <label className="sr-only" htmlFor={selectId}>
                    Papel de {member.displayName}
                  </label>
                  <NativeSelect
                    id={selectId}
                    value={member.role}
                    className="w-full sm:w-40"
                    onChange={(event) => {
                      const value = event.currentTarget.value
                      if (isAssignableRole(value) && value !== member.role) {
                        action.open({ kind: 'role', member, role: value })
                      }
                    }}
                  >
                    {ASSIGNABLE_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Remover ${member.displayName} da viagem`}
                    onClick={() => {
                      action.open({ kind: 'remove', member })
                    }}
                  >
                    Remover
                  </Button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      {target?.kind === 'role' ? (
        <ConfirmDialog
          title="Mudar o papel?"
          description={
            <p>
              {target.member.displayName} passará a ser{' '}
              <strong className="font-medium text-foreground">{ROLE_LABELS[target.role]}</strong>.{' '}
              {ROLE_HINTS[target.role]}
            </p>
          }
          confirmLabel="Mudar papel"
          returnFocusTo={focusList}
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}

      {target?.kind === 'remove' ? (
        <ConfirmDialog
          title="Remover da viagem?"
          description={
            <p>
              {target.member.displayName} perde o acesso a esta viagem. Para voltar, precisará de um
              novo convite.
            </p>
          }
          confirmLabel="Remover"
          destructive
          returnFocusTo={focusList}
          pending={action.pending}
          error={action.error}
          onConfirm={() => void action.confirm()}
          onClose={action.close}
        />
      ) : null}
    </>
  )
}
