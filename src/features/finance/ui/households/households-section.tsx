import { ChevronRight } from 'lucide-react'
import { useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { FormAlert } from '@/components/form-alert'
import { Modal } from '@/components/modal'
import { NoticeBanner } from '@/components/notice-banner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { HOUSEHOLD_KIND_LABELS } from '@/features/finance/data/category-labels'
import {
  householdLabel,
  type FinanceFailure,
  type HouseholdInput,
  type HouseholdKind,
  type HouseholdView,
  type MemberView,
} from '@/features/finance/data/finance-api'
import { useFocusOnShrink } from '@/hooks/use-focus-on-shrink'
import type { TransientNotice } from '@/hooks/use-transient-notice'

import { useFinanceConfirm } from '../overview/use-finance-confirm'
import { useFinanceMutation } from '../overview/use-finance-mutation'

type WriteResult = { ok: true } | FinanceFailure

type HouseholdsSectionProps = {
  households: readonly HouseholdView[]
  members: readonly MemberView[]
  /** owner/editor */
  canEdit: boolean
  /** Devolve o id do grupo criado, para abrir o modal dele. */
  onCreate: (input: HouseholdInput) => Promise<{ ok: true; id: string } | FinanceFailure>
  onRename: (householdId: string, name: string) => Promise<WriteResult>
  onDelete: (householdId: string) => Promise<WriteResult>
  onAssign: (userId: string, householdId: string | null) => Promise<WriteResult>
  /** Aviso de sucesso; com o modal aberto aparece dentro dele (o resto da página fica inerte). */
  notice: TransientNotice | null
}

const NAME_MAX = 60

/** Troca de grupo ainda não refletida nos dados: vale só enquanto `members` for o mesmo array. */
type Optimistic = { members: readonly MemberView[]; userId: string; householdId: string | null }

/** Membros com a troca otimista aplicada (o que a tela mostra até a recarga chegar). */
function withOptimistic(
  members: readonly MemberView[],
  optimistic: Optimistic | null,
): readonly MemberView[] {
  if (optimistic?.members !== members) return members
  return members.map((member) =>
    member.userId === optimistic.userId
      ? { ...member, householdId: optimistic.householdId }
      : member,
  )
}

function peopleLabel(names: readonly string[]): string {
  return names.length > 0 ? names.join(', ') : 'Ninguém ainda'
}

/**
 * Casais e famílias: uma lista única com o nome e as pessoas de cada grupo. Quem edita
 * (owner/editor) abre o grupo num modal para renomear, escolher as pessoas e apagar.
 */
export function HouseholdsSection({
  households,
  members,
  canEdit,
  onCreate,
  onRename,
  onDelete,
  onAssign,
  notice,
}: HouseholdsSectionProps) {
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<HouseholdKind>('couple')
  const [openId, setOpenId] = useState<string | null>(null)
  const [optimistic, setOptimistic] = useState<Optimistic | null>(null)
  const create = useFinanceMutation(() => {})
  const sectionRef = useRef<HTMLElement>(null)
  const focusSection = () => sectionRef.current
  useFocusOnShrink(households.length, focusSection)

  const open = households.find((household) => household.id === openId) ?? null
  const shown = withOptimistic(members, optimistic)
  const label = (household: HouseholdView) => householdLabel(household, shown)

  // Sem nome, o grupo aparece com os nomes das pessoas; depois de criar, o modal abre para
  // escolher quem faz parte.
  async function submitCreate() {
    let createdId: string | null = null
    const done = await create.run(async () => {
      const result = await onCreate({ name: newName, kind: newKind })
      if (result.ok) createdId = result.id
      return result
    })
    if (done) {
      setNewName('')
      setOpenId(createdId)
    }
  }

  function namesIn(householdId: string): string[] {
    return shown
      .filter((member) => member.householdId === householdId)
      .map((member) => member.displayName)
  }

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="households-title"
      className="outline-none"
    >
      <h3 id="households-title" className="text-2xl leading-tight font-normal">
        Casais e famílias
      </h3>
      <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
        Junta os saldos de quem divide as contas. Casal/família com despesa na conta conjunta fica
        travado.
      </p>

      {open ? null : <NoticeBanner notice={notice} className="mt-4" />}

      {households.length === 0 ? (
        <p className="mt-4 border-t border-foreground/15 pt-4 text-[0.9375rem] text-muted-foreground">
          Nenhum casal ou família criado. Cada pessoa conta sozinha nos saldos.
        </p>
      ) : (
        <ul aria-label="Casais e famílias" className="mt-4 border-t border-foreground/15">
          {households.map((household) => {
            const kind = HOUSEHOLD_KIND_LABELS[household.kind]
            const people = peopleLabel(namesIn(household.id))
            const content = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-lg">{label(household)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {kind}: {people}
                  </span>
                </span>
                {canEdit ? (
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                ) : null}
              </>
            )
            return (
              <li key={household.id} className="border-b border-border">
                {canEdit ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenId(household.id)
                    }}
                    className="flex min-h-11 w-full items-center gap-3 py-3 text-left transition-colors outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-center gap-3 py-3">{content}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canEdit ? (
        <form
          className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            void submitCreate()
          }}
        >
          <div className="flex flex-1 flex-col gap-2">
            <Label htmlFor="nucleo-novo-nome">Nome do novo casal/família (opcional)</Label>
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
          <Button type="submit" disabled={create.pending}>
            Criar casal/família
          </Button>
        </form>
      ) : null}
      {create.error ? <FormAlert className="mt-4">{create.error}</FormAlert> : null}

      {canEdit && open ? (
        <HouseholdPanel
          key={open.id}
          household={open}
          title={label(open)}
          allHouseholds={households}
          members={shown}
          label={label}
          notice={notice}
          returnFocusTo={focusSection}
          onClose={() => {
            setOpenId(null)
          }}
          onRename={(name) => onRename(open.id, name)}
          onDelete={async () => {
            const result = await onDelete(open.id)
            if (result.ok) setOpenId(null)
            return result
          }}
          onAssign={async (userId, householdId) => {
            setOptimistic({ members, userId, householdId })
            const result = await onAssign(userId, householdId)
            if (!result.ok) setOptimistic(null)
            return result
          }}
        />
      ) : null}
    </section>
  )
}

type HouseholdPanelProps = {
  household: HouseholdView
  /** Nome de exibição (o escolhido ou as pessoas, já com a troca otimista). */
  title: string
  /** Todos os grupos, para dizer em qual a pessoa está hoje. */
  allHouseholds: readonly HouseholdView[]
  /** Já com a troca otimista aplicada. */
  members: readonly MemberView[]
  label: (household: HouseholdView) => string
  notice: TransientNotice | null
  returnFocusTo: () => HTMLElement | null
  onClose: () => void
  onRename: (name: string) => Promise<WriteResult>
  onDelete: () => Promise<WriteResult>
  onAssign: (userId: string, householdId: string | null) => Promise<WriteResult>
}

/** Modal de um grupo: nome, pessoas (marcar inclui; desmarcar tira) e apagar. */
function HouseholdPanel({
  household,
  title,
  allHouseholds,
  members,
  label,
  notice,
  returnFocusTo,
  onClose,
  onRename,
  onDelete,
  onAssign,
}: HouseholdPanelProps) {
  const saved = household.customName ?? ''
  const [name, setName] = useState(saved)
  const mutation = useFinanceMutation(() => {})
  const remove = useFinanceConfirm<HouseholdView>(() => onDelete())
  const trimmed = name.trim()
  const kind = HOUSEHOLD_KIND_LABELS[household.kind]

  return (
    <Modal
      title={title}
      subtitle={kind}
      returnFocusTo={returnFocusTo}
      onClose={() => {
        if (!remove.target) onClose()
      }}
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (!mutation.pending && trimmed !== saved) {
            void mutation.run(() => onRename(trimmed))
          }
        }}
      >
        <Label htmlFor={`nucleo-nome-${household.id}`}>Nome do casal/família (opcional)</Label>
        <div className="flex gap-3">
          <Input
            id={`nucleo-nome-${household.id}`}
            value={name}
            maxLength={NAME_MAX}
            autoComplete="off"
            aria-describedby={`nucleo-nome-dica-${household.id}`}
            onChange={(event) => {
              setName(event.currentTarget.value)
            }}
          />
          {/* aria-disabled em vez de disabled: o botão focado não perde o foco depois de salvar. */}
          <Button
            type="submit"
            variant="outline"
            aria-disabled={mutation.pending || trimmed === saved}
            className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
          >
            Salvar nome
          </Button>
        </div>
        <p id={`nucleo-nome-dica-${household.id}`} className="text-xs text-muted-foreground">
          Sem nome, aparecem os nomes das pessoas.
        </p>
      </form>

      <fieldset className="mt-8">
        <legend className="eyebrow">Quem faz parte</legend>
        <ul className="mt-2 border-t border-foreground/15">
          {members.map((member) => {
            const current = member.householdId
            const inThis = current === household.id
            const otherName =
              current !== null && !inThis
                ? (() => {
                    const other = allHouseholds.find((item) => item.id === current)
                    return other ? label(other) : 'outro casal/família'
                  })()
                : null
            const elsewhere = otherName ? `Hoje em ${otherName}; marcar muda para este.` : null
            return (
              <li key={member.userId} className="border-b border-border">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 py-2 text-[0.9375rem]">
                  <input
                    type="checkbox"
                    checked={inThis}
                    aria-disabled={mutation.pending}
                    aria-describedby={elsewhere ? `nucleo-hint-${member.userId}` : undefined}
                    onChange={(event) => {
                      // Durante uma escrita a caixa fica como está (controlada) e o foco não sai.
                      if (mutation.pending) return
                      const next = event.currentTarget.checked ? household.id : null
                      void mutation.run(() => onAssign(member.userId, next))
                    }}
                    className="size-5 shrink-0 accent-primary-ink aria-disabled:opacity-50"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block">{member.displayName}</span>
                    {elsewhere ? (
                      <span
                        id={`nucleo-hint-${member.userId}`}
                        className="block text-xs text-muted-foreground"
                      >
                        {elsewhere}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      </fieldset>

      {mutation.error ? <FormAlert className="mt-4">{mutation.error}</FormAlert> : null}
      <NoticeBanner notice={notice} className="mt-4" />

      <Button
        type="button"
        variant="outline"
        className="mt-8 aria-disabled:pointer-events-none aria-disabled:opacity-50"
        aria-disabled={mutation.pending}
        onClick={() => {
          if (!mutation.pending) remove.open(household)
        }}
      >
        Apagar casal/família
      </Button>

      {remove.target ? (
        <ConfirmDialog
          title="Apagar este casal/família?"
          description={
            <p>
              {title} deixa de existir e as pessoas dele voltam a contar sozinhas nos saldos. As
              despesas e os pagamentos não mudam.
            </p>
          }
          confirmLabel="Apagar casal/família"
          destructive
          returnFocusTo={returnFocusTo}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => void remove.confirm()}
          onClose={remove.close}
        />
      ) : null}
    </Modal>
  )
}
