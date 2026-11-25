import { useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import type {
  FinanceFailure,
  HouseholdInput,
  HouseholdKind,
  HouseholdView,
  MemberView,
} from '@/features/finance/data/finance-api'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'

import { HOUSEHOLD_KIND_LABELS } from '@/features/finance/data/category-labels'
import { useFinanceConfirm } from './use-finance-confirm'
import { useFinanceMutation } from './use-finance-mutation'

type WriteResult = { ok: true } | FinanceFailure

type HouseholdsSectionProps = {
  households: readonly HouseholdView[]
  members: readonly MemberView[]
  /** owner/editor */
  canEdit: boolean
  onCreate: (input: HouseholdInput) => Promise<WriteResult>
  onRename: (householdId: string, name: string) => Promise<WriteResult>
  onDelete: (householdId: string) => Promise<WriteResult>
  onAssign: (userId: string, householdId: string | null) => Promise<WriteResult>
}

const NAME_MAX = 60

function HouseholdRow({
  household,
  disabled,
  onRename,
  onAskDelete,
}: {
  household: HouseholdView
  disabled: boolean
  onRename: (name: string) => void
  onAskDelete: () => void
}) {
  const [name, setName] = useState(household.name)
  const inputId = `nucleo-nome-${household.id}`
  const trimmed = name.trim()
  return (
    <li className="border-b border-border py-4">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault()
          if (trimmed !== '' && trimmed !== household.name) onRename(trimmed)
        }}
      >
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor={inputId}>
            Nome de {household.name} ({HOUSEHOLD_KIND_LABELS[household.kind].toLowerCase()})
          </Label>
          <Input
            id={inputId}
            value={name}
            maxLength={NAME_MAX}
            onChange={(event) => {
              setName(event.currentTarget.value)
            }}
          />
        </div>
        <div className="flex gap-3">
          <Button
            type="submit"
            variant="outline"
            disabled={disabled || trimmed === '' || trimmed === household.name}
            aria-label={`Salvar nome de ${household.name}`}
          >
            Salvar nome
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            aria-label={`Apagar ${household.name}`}
            onClick={onAskDelete}
          >
            Apagar
          </Button>
        </div>
      </form>
    </li>
  )
}

/** Casais e famílias: agrupam saldos e servem de atalho ao dividir. Só owner/editor editam. */
export function HouseholdsSection({
  households,
  members,
  canEdit,
  onCreate,
  onRename,
  onDelete,
  onAssign,
}: HouseholdsSectionProps) {
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<HouseholdKind>('couple')
  const mutation = useFinanceMutation(() => {})
  const remove = useFinanceConfirm<HouseholdView>((household) => onDelete(household.id))
  const deleting = remove.target
  const sectionRef = useRef<HTMLElement>(null)
  const focusSection = () => sectionRef.current
  useFocusOnShrink(households.length, focusSection)
  // Troca de grupo ainda não refletida no snapshot: vale só enquanto `members` for o mesmo array,
  // então expira sozinha quando a recarga traz os dados novos (e some se a escrita falhar).
  const [optimistic, setOptimistic] = useState<{
    members: readonly MemberView[]
    userId: string
    value: string
  } | null>(null)

  async function assign(userId: string, value: string) {
    setOptimistic({ members, userId, value })
    const done = await mutation.run(() => onAssign(userId, value === '' ? null : value))
    if (!done) setOptimistic(null)
  }

  async function create() {
    const name = newName.trim()
    if (name === '') return
    const done = await mutation.run(() => onCreate({ name, kind: newKind }))
    if (done) setNewName('')
  }

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="finance-households-title"
      className="outline-none"
    >
      <h3 id="finance-households-title" className="text-2xl leading-tight font-normal">
        Casais e famílias
      </h3>
      <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Um casal ou família agrupa os saldos de quem vive junto e serve de atalho ao dividir uma
        despesa: escolher o grupo inclui todos os membros dele. Um grupo também pode pagar por conta
        conjunta; enquanto tiver despesa conjunta, a composição fica travada (ninguém entra, sai ou
        muda de grupo, e o grupo não pode ser apagado). Para mudar, edite essas despesas para
        pagamento individual ou apague-as antes.
      </p>

      {mutation.error ? <FormAlert className="mt-4">{mutation.error}</FormAlert> : null}

      {households.length === 0 ? (
        <p className="mt-4 border-t border-foreground/15 pt-4 text-[0.9375rem] text-muted-foreground">
          Nenhum casal ou família criado. Cada pessoa conta sozinha nos saldos.
        </p>
      ) : canEdit ? (
        <ul aria-label="Casais e famílias" className="mt-4 border-t border-foreground/15">
          {households.map((household) => (
            <HouseholdRow
              key={`${household.id}:${household.name}`}
              household={household}
              disabled={mutation.pending}
              onRename={(name) => {
                void mutation.run(() => onRename(household.id, name))
              }}
              onAskDelete={() => {
                remove.open(household)
              }}
            />
          ))}
        </ul>
      ) : (
        <ul aria-label="Casais e famílias" className="mt-4 border-t border-foreground/15">
          {households.map((household) => (
            <li key={household.id} className="border-b border-border py-4">
              <p className="font-serif text-lg">{household.name}</p>
              <p className="text-xs text-muted-foreground">
                {HOUSEHOLD_KIND_LABELS[household.kind]}:{' '}
                {members
                  .filter((member) => member.householdId === household.id)
                  .map((member) => member.displayName)
                  .join(', ') || 'sem membros'}
              </p>
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <>
          <form
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault()
              void create()
            }}
          >
            <div className="flex flex-1 flex-col gap-2">
              <Label htmlFor="nucleo-novo-nome">Nome do novo grupo</Label>
              <Input
                id="nucleo-novo-nome"
                value={newName}
                maxLength={NAME_MAX}
                autoComplete="off"
                onChange={(event) => {
                  setNewName(event.currentTarget.value)
                }}
              />
            </div>
            <div className="flex flex-col gap-2 sm:w-40">
              <Label htmlFor="nucleo-novo-tipo">Tipo</Label>
              <NativeSelect
                id="nucleo-novo-tipo"
                value={newKind}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  if (value === 'couple' || value === 'family') setNewKind(value)
                }}
              >
                <option value="couple">Casal</option>
                <option value="family">Família</option>
              </NativeSelect>
            </div>
            <Button type="submit" disabled={mutation.pending || newName.trim() === ''}>
              Criar grupo
            </Button>
          </form>

          {households.length > 0 ? (
            <div className="mt-8">
              <h4 className="eyebrow">Quem está em cada grupo</h4>
              <ul aria-label="Grupo de cada pessoa" className="mt-2 border-t border-foreground/15">
                {members.map((member) => {
                  const selectId = `nucleo-membro-${member.userId}`
                  const shown =
                    optimistic?.members === members && optimistic.userId === member.userId
                      ? optimistic.value
                      : (member.householdId ?? '')
                  return (
                    <li
                      key={member.userId}
                      className="flex flex-col gap-2 border-b border-border py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <Label htmlFor={selectId} className="font-serif text-lg font-normal">
                        {member.displayName}
                      </Label>
                      <NativeSelect
                        id={selectId}
                        aria-label={`Grupo de ${member.displayName}`}
                        className="sm:w-64"
                        value={shown}
                        disabled={mutation.pending}
                        onChange={(event) => {
                          void assign(member.userId, event.currentTarget.value)
                        }}
                      >
                        <option value="">Sem grupo</option>
                        {households.map((household) => (
                          <option key={household.id} value={household.id}>
                            {household.name} ({HOUSEHOLD_KIND_LABELS[household.kind].toLowerCase()})
                          </option>
                        ))}
                      </NativeSelect>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Apagar este grupo?"
          description={
            <p>
              {deleting.name} deixa de existir e as pessoas dele voltam a contar sozinhas nos
              saldos. As despesas e os pagamentos não mudam.
            </p>
          }
          confirmLabel="Apagar grupo"
          destructive
          returnFocusTo={focusSection}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => void remove.confirm()}
          onClose={remove.close}
        />
      ) : null}
    </section>
  )
}
