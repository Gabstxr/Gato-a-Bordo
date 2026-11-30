import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { UnsavedChangesGuard } from '@/components/unsaved-changes-guard'
import { SoloTripNotice } from '@/features/finance/ui/solo-trip-notice'
import type { HouseholdMap } from '@/features/finance'
import {
  EXPENSE_CATEGORIES,
  type HouseholdView,
  type MemberView,
} from '@/features/finance/data/finance-api'
import { EXPENSE_CATEGORY_LABELS } from '@/features/finance/data/category-labels'
import { tripDateWindow } from '@/lib/dates'

import { DESCRIPTION_MAX, previewSplit, type ExpenseRules } from './expense-form-model'
import {
  createExpenseFormSchema,
  type ExpenseFormInput,
  type ExpenseFormValues,
} from './expense-form-schema'
import { normalizeExpenseRaw, soloExpenseValues } from './expense-form-values'
import { ParticipantsFieldset } from './participants-fieldset'
import { PayerField } from './payer-field'
import { SplitModeFieldset } from './split-mode-fieldset'

export type ExpenseSubmitResult = { ok: true } | { ok: false; message: string }

type ExpenseFormProps = {
  trip: { id: string; currency: string; startDate: string; endDate: string }
  members: readonly MemberView[]
  households: readonly HouseholdView[]
  householdMap: HouseholdMap
  currentUserId: string
  initialValues: ExpenseFormInput
  /** Id da despesa em edição (usado só nas mensagens do motor). */
  expenseId?: string
  submitLabel: string
  submittingLabel: string
  /** Para onde o "Cancelar" leva. */
  cancelTo: string
  /** A gravação fica com quem usa o formulário. */
  onSubmit: (values: ExpenseFormValues) => Promise<ExpenseSubmitResult>
}

/** Formulário de despesa (criar e editar): campos, divisão por pessoa e prévia ao vivo. */
export function ExpenseForm({
  trip,
  members,
  households,
  householdMap,
  currentUserId,
  initialValues,
  expenseId,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: ExpenseFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  // Viagem de uma pessoa só: a despesa é toda dela, sem escolher quem pagou nem como dividir.
  const soloMember = members.length === 1 ? (members[0] ?? null) : null
  const solo = soloMember !== null
  const groupErrorRef = useRef<HTMLParagraphElement>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)

  const rules = useMemo<ExpenseRules>(
    () => ({
      tripStart: trip.startDate,
      tripEnd: trip.endDate,
      currency: trip.currency,
      ctx: { members: members.map((member) => member.userId), households: householdMap },
    }),
    [trip.startDate, trip.endDate, trip.currency, members, householdMap],
  )
  const schema = useMemo(() => createExpenseFormSchema(rules, expenseId), [rules, expenseId])

  const form = useForm<ExpenseFormInput, unknown, ExpenseFormValues>({
    resolver: zodResolver(schema),
    defaultValues: soloMember ? soloExpenseValues(initialValues, soloMember.userId) : initialValues,
  })
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty, isSubmitting, submitCount },
  } = form

  const raw = useWatch({
    control,
    compute: (values) =>
      normalizeExpenseRaw(
        values,
        soloMember ? soloExpenseValues(initialValues, soloMember.userId) : initialValues,
      ),
  })
  const preview = useMemo(() => previewSplit(raw, rules), [raw, rules])
  const bounds = tripDateWindow(trip.startDate, trip.endDate)

  // Se o único erro é o do grupo (sem campo para receber o foco), leva o foco até ele.
  const onlyGroupError =
    errors.participants?.message !== undefined && Object.keys(errors).length === 1
  useEffect(() => {
    if (submitCount > 0 && onlyGroupError) groupErrorRef.current?.focus()
  }, [submitCount, onlyGroupError])

  useEffect(() => {
    if (formError) formErrorRef.current?.focus()
  }, [formError])

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={submit} aria-busy={isSubmitting} className="flex flex-col gap-6">
        <UnsavedChangesGuard when={isDirty} submitting={isSubmitting} />
        <FormField
          id="despesa-descricao"
          label="Descrição"
          hint="Ex.: Jantar no Mercado Central."
          error={errors.description?.message}
        >
          {(control) => (
            <Input
              {...control}
              {...register('description')}
              maxLength={DESCRIPTION_MAX}
              autoComplete="off"
            />
          )}
        </FormField>

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            id="despesa-valor"
            label={`Valor (${trip.currency})`}
            hint="Ex.: 1.234,56"
            error={errors.amount?.message}
          >
            {(control) => (
              <Input
                {...control}
                {...register('amount')}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
              />
            )}
          </FormField>
          <FormField id="despesa-data" label="Data" error={errors.spentOn?.message}>
            {(control) => (
              <Input
                {...control}
                {...register('spentOn')}
                type="date"
                {...(bounds ? { min: bounds.min, max: bounds.max } : {})}
              />
            )}
          </FormField>
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField id="despesa-categoria" label="Categoria" error={errors.category?.message}>
            {(control) => (
              <NativeSelect {...control} {...register('category')}>
                {EXPENSE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {EXPENSE_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </FormField>
          {solo ? null : (
            <PayerField
              members={members}
              households={households}
              currentUserId={currentUserId}
              paidBy={raw.paidBy}
              paidByHouseholdId={raw.paidByHouseholdId}
              error={errors.paidBy?.message}
            />
          )}
        </div>

        {solo ? (
          <SoloTripNotice tripId={trip.id} />
        ) : (
          <>
            <SplitModeFieldset />

            <ParticipantsFieldset
              members={members}
              households={households}
              currentUserId={currentUserId}
              rules={rules}
              raw={raw}
              preview={preview}
              errorRef={groupErrorRef}
            />
          </>
        )}

        {formError ? (
          <div ref={formErrorRef} tabIndex={-1} className="outline-none">
            <FormAlert>{formError}</FormAlert>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
            <Link to={cancelTo}>Cancelar</Link>
          </Button>
          <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting ? submittingLabel : submitLabel}
          </Button>
        </div>
      </form>
    </FormProvider>
  )
}
