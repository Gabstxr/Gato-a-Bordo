import type { Ref } from 'react'
import { useFormContext } from 'react-hook-form'

import { FormField } from '@/components/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { HouseholdView, MemberView } from '@/features/finance/data/finance-api'
import { formatCents } from '@/lib/money'

import {
  EXTRA_PEOPLE_MAX_LENGTH,
  jointHasNoDebt,
  type ExpenseFormRaw,
  type ExpenseRules,
  type SplitPreview,
} from './expense-form-model'
import type { ExpenseFormInput, ExpenseFormValues } from './expense-form-schema'
import { HouseholdShortcut } from './household-shortcut'
import { SplitSummary } from './split-summary'

type ParticipantsFieldsetProps = {
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  currentUserId: string
  rules: ExpenseRules
  /** Valores atuais do formulário (para a prévia ao vivo). */
  raw: ExpenseFormRaw
  preview: SplitPreview
  /** Recebe o foco quando o erro do grupo (ex.: ninguém marcado) bloqueia o envio. */
  errorRef: Ref<HTMLParagraphElement>
}

const GROUP_ERROR_ID = 'despesa-participantes-erro'

/**
 * Quem participa da divisão, com atalhos por núcleo, o campo extra de cada modo e a prévia
 * "quanto cabe a cada um".
 */
export function ParticipantsFieldset({
  members,
  households,
  currentUserId,
  rules,
  raw,
  preview,
  errorRef,
}: ParticipantsFieldsetProps) {
  const {
    register,
    setValue,
    formState: { errors, isSubmitting },
  } = useFormContext<ExpenseFormInput, unknown, ExpenseFormValues>()
  const mode = raw.splitMode
  const groupMessage: unknown = errors.participants?.message
  const groupError = typeof groupMessage === 'string' ? groupMessage : undefined

  const partByUser = new Map(
    preview.kind === 'ok' ? preview.parts.map((part) => [part.userId, part.amountCents]) : [],
  )

  const payerHousehold = households.find((household) => household.id === raw.paidByHouseholdId)
  const jointNote = payerHousehold
    ? jointHasNoDebt(raw, rules.ctx, preview)
      ? `Pago pela conta conjunta de ${payerHousehold.name} — sem dívida entre vocês nesta despesa.`
      : `Pago pela conta conjunta de ${payerHousehold.name}: o valor conta igual para cada um, mas as partes são diferentes. Pode sobrar um acerto entre vocês.`
    : null

  const groups = households
    .map((household) => ({
      household,
      members: members.filter((member) => member.householdId === household.id),
    }))
    .filter((group) => group.members.length > 0)

  return (
    <fieldset
      className="flex flex-col gap-4"
      aria-describedby={groupError ? GROUP_ERROR_ID : undefined}
    >
      <legend className="mb-1 text-sm font-medium">Quem divide</legend>

      {groups.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Marca ou desmarca todos de uma vez.
          </p>
          {groups.map((group) => (
            <HouseholdShortcut
              key={group.household.id}
              household={group.household}
              members={group.members}
              disabled={isSubmitting}
              selectedCount={
                group.members.filter((member) => raw.participants[member.userId]?.included).length
              }
              onToggle={(checked) => {
                for (const member of group.members) {
                  setValue(`participants.${member.userId}.included`, checked, {
                    shouldDirty: true,
                  })
                }
              }}
            />
          ))}
        </div>
      ) : null}

      <ul className="flex flex-col divide-y divide-border rounded-md border border-input bg-card">
        {members.map((member) => {
          const included = raw.participants[member.userId]?.included === true
          const rowErrors = errors.participants?.[member.userId]
          const inputId = `despesa-${mode}-${member.userId}`
          const fieldError =
            mode === 'by_amount' ? rowErrors?.amount?.message : rowErrors?.shares?.message
          const errorId = fieldError ? `${inputId}-erro` : undefined
          const partCents = partByUser.get(member.userId)
          const name =
            member.userId === currentUserId ? `${member.displayName} (você)` : member.displayName

          return (
            <li key={member.userId} className="flex flex-col gap-2 px-4 py-1">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    {...register(`participants.${member.userId}.included`)}
                    className="size-5 shrink-0 accent-primary-ink"
                  />
                  <span className="font-medium">{name}</span>
                </label>
                {included && partCents !== undefined ? (
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {formatCents(partCents, rules.currency)}
                  </span>
                ) : null}
              </div>

              {included && mode === 'by_amount' ? (
                <div className="flex flex-col gap-1 pb-2 pl-8">
                  <Label htmlFor={inputId} className="sr-only">
                    Valor de {member.displayName}
                  </Label>
                  <Input
                    id={inputId}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0,00"
                    aria-invalid={Boolean(fieldError)}
                    aria-describedby={errorId}
                    {...register(`participants.${member.userId}.amount`)}
                  />
                  {fieldError ? (
                    <p id={errorId} className="text-sm text-destructive">
                      {fieldError}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {included && mode === 'by_share' ? (
                <div className="flex flex-col gap-1 pb-2 pl-8">
                  <Label htmlFor={inputId} className="sr-only">
                    Cotas de {member.displayName}
                  </Label>
                  <Input
                    id={inputId}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-invalid={Boolean(fieldError)}
                    aria-describedby={errorId}
                    {...register(`participants.${member.userId}.shares`)}
                  />
                  {fieldError ? (
                    <p id={errorId} className="text-sm text-destructive">
                      {fieldError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      {mode === 'equal' ? (
        <FormField
          id="despesa-fora-do-app"
          label="Pessoas fora do app"
          hint="Quem viaja com vocês sem conta no app. Cada pessoa conta na divisão, mas a parte delas fica com quem pagou."
          error={errors.extraPeople?.message}
        >
          {(control) => (
            <Input
              {...control}
              {...register('extraPeople')}
              inputMode="numeric"
              autoComplete="off"
              maxLength={EXTRA_PEOPLE_MAX_LENGTH}
              className="w-24"
            />
          )}
        </FormField>
      ) : null}

      {groupError ? (
        <p
          ref={errorRef}
          id={GROUP_ERROR_ID}
          tabIndex={-1}
          className="text-sm text-destructive outline-none"
        >
          {groupError}
        </p>
      ) : null}

      <SplitSummary
        raw={raw}
        preview={preview}
        ctx={rules.ctx}
        currency={rules.currency}
        jointNote={jointNote}
      />
    </fieldset>
  )
}
