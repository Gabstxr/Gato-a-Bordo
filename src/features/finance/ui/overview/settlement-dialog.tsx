import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { toDateOnly, tripDateWindow } from '@/lib/dates'
import { centsToInput } from '@/lib/money'

import {
  createSettlementFormSchema,
  SETTLEMENT_NOTE_MAX,
  type SettlementFormInput,
  type SettlementFormValues,
} from './settlement-schema'

export type PersonOption = { userId: string; label: string }

export type SettlementDraft = {
  fromUserId: string
  toUserId: string
  /** Valor sugerido, em centavos; `null` deixa o campo em branco. */
  amountCents: number | null
}

type SettlementDialogProps = {
  title: string
  description: string
  fromOptions: readonly PersonOption[]
  toOptions: readonly PersonOption[]
  draft: SettlementDraft
  currency: string
  /** Datas da viagem (YYYY-MM-DD): a data do pagamento fica a 1 ano delas, como no banco. */
  tripStartDate: string
  tripEndDate: string
  /** Devolve a mensagem de falha, ou `null` se gravou (o pai então fecha o diálogo). */
  onSubmit: (values: SettlementFormValues) => Promise<string | null>
  onClose: () => void
}

/**
 * Formulário de "registrar pagamento" num `<dialog>` modal: quem pagou, quem recebeu, valor
 * (pré-preenchido e editável), data (hoje, no fuso local) e observação opcional.
 */
export function SettlementDialog({
  title,
  description,
  fromOptions,
  toOptions,
  draft,
  currency,
  tripStartDate,
  tripEndDate,
  onSubmit,
  onClose,
}: SettlementDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const fieldPrefix = useId()
  const [submitError, setSubmitError] = useState<string | null>(null)
  const dateWindow = useMemo(
    () => tripDateWindow(tripStartDate, tripEndDate),
    [tripStartDate, tripEndDate],
  )
  const [today] = useState(() => {
    const now = toDateOnly(new Date())
    if (!dateWindow) return now
    return now < dateWindow.min ? dateWindow.min : now > dateWindow.max ? dateWindow.max : now
  })
  const suggestedCents = draft.amountCents
  const schema = useMemo(
    () => createSettlementFormSchema({ currency, suggestedCents, dateWindow }),
    [currency, suggestedCents, dateWindow],
  )

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SettlementFormInput, unknown, SettlementFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      fromUserId: draft.fromUserId,
      toUserId: draft.toUserId,
      amount: draft.amountCents === null ? '' : centsToInput(draft.amountCents),
      paidAt: today,
      note: '',
    },
  })

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('input, select')?.focus()
    return () => {
      if (dialog.open) dialog.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  const submit = handleSubmit(async (values) => {
    setSubmitError(null)
    const message = await onSubmit(values)
    if (message !== null) setSubmitError(message)
  })

  const fromId = `${fieldPrefix}-de`
  const toId = `${fieldPrefix}-para`
  const amountId = `${fieldPrefix}-valor`
  const dateId = `${fieldPrefix}-data`
  const noteId = `${fieldPrefix}-obs`

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        if (!isSubmitting) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2.5rem)] max-w-md overflow-y-auto rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg outline-none backdrop:bg-foreground/40 sm:p-8"
    >
      <h2 id={titleId} className="text-2xl leading-tight font-normal">
        {title}
      </h2>
      <p id={descriptionId} className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
        {description}
      </p>

      <form
        onSubmit={(event) => void submit(event)}
        noValidate
        className="mt-6 flex flex-col gap-5"
      >
        <FormField id={fromId} label="Quem pagou" error={errors.fromUserId?.message}>
          {(control) => (
            <NativeSelect {...control} {...register('fromUserId')}>
              {fromOptions.map((option) => (
                <option key={option.userId} value={option.userId}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField id={toId} label="Quem recebeu" error={errors.toUserId?.message}>
          {(control) => (
            <NativeSelect {...control} {...register('toUserId')}>
              {toOptions.map((option) => (
                <option key={option.userId} value={option.userId}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField id={amountId} label="Valor" error={errors.amount?.message}>
          {(control) => (
            <Input {...control} {...register('amount')} inputMode="decimal" autoComplete="off" />
          )}
        </FormField>
        <FormField id={dateId} label="Data do pagamento" error={errors.paidAt?.message}>
          {(control) => (
            <Input
              {...control}
              {...register('paidAt')}
              type="date"
              min={dateWindow?.min}
              max={dateWindow?.max}
            />
          )}
        </FormField>
        <FormField id={noteId} label="Observação" optional error={errors.note?.message}>
          {(control) => (
            <Input
              {...control}
              {...register('note')}
              maxLength={SETTLEMENT_NOTE_MAX}
              autoComplete="off"
            />
          )}
        </FormField>

        {submitError ? <FormAlert>{submitError}</FormAlert> : null}

        <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Registrando…' : 'Registrar pagamento'}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
