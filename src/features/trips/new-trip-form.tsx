import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

import { CoverPicker } from './cover-picker'
import {
  CURRENCY_LABELS,
  TRIP_CURRENCIES,
  TRIP_FORM_DEFAULTS,
  tripFormSchema,
  type TripFormInput,
  type TripFormValues,
} from './trip-form-schema'

export type NewTripSubmitResult = { ok: true } | { ok: false; message: string }

type NewTripFormProps = {
  onSubmit: (values: TripFormValues, cover: File | null) => Promise<NewTripSubmitResult>
}

/** Formulário de nova viagem. A gravação fica com quem o usa (`onSubmit`). */
export function NewTripForm({ onSubmit }: NewTripFormProps) {
  const [cover, setCover] = useState<File | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TripFormInput, unknown, TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: TRIP_FORM_DEFAULTS,
  })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values, cover)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <FormField
        id="viagem-titulo"
        label="Título"
        hint="Ex.: Férias de julho, Aniversário da Ana."
        error={errors.title?.message}
      >
        {(control) => <Input {...control} {...register('title')} maxLength={120} />}
      </FormField>

      <FormField id="viagem-destino" label="Destino" error={errors.destination?.message}>
        {(control) => (
          <Input {...control} {...register('destination')} maxLength={120} autoComplete="off" />
        )}
      </FormField>

      <div className="grid gap-6 sm:grid-cols-2">
        <FormField id="viagem-inicio" label="Data de início" error={errors.startDate?.message}>
          {(control) => <Input {...control} {...register('startDate')} type="date" />}
        </FormField>
        <FormField id="viagem-fim" label="Data de fim" error={errors.endDate?.message}>
          {(control) => <Input {...control} {...register('endDate')} type="date" />}
        </FormField>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <FormField id="viagem-moeda" label="Moeda" error={errors.currency?.message}>
          {(control) => (
            <NativeSelect {...control} {...register('currency')}>
              {TRIP_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {CURRENCY_LABELS[currency]}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField
          id="viagem-orcamento"
          label="Orçamento"
          optional
          hint="Na moeda escolhida. Ex.: 4.500,00"
          error={errors.budget?.message}
        >
          {(control) => (
            <Input
              {...control}
              {...register('budget')}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
            />
          )}
        </FormField>
      </div>

      <CoverPicker value={cover} onChange={setCover} disabled={isSubmitting} />

      <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
          {isSubmitting ? 'Criando viagem…' : 'Criar viagem'}
        </Button>
      </div>
    </form>
  )
}
