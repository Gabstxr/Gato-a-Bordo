import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useController, useForm } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { getUnsplashService, type UnsplashService } from '@/lib/unsplash'

import { CoverPicker } from './cover-picker'
import { DateRangeField } from './date-range-field'
import { DestinationField } from './destination-field'
import {
  CURRENCY_LABELS,
  TRIP_CURRENCIES,
  TRIP_FORM_DEFAULTS,
  tripFormSchema,
  type TripFormInput,
  type TripFormValues,
} from './trip-form-schema'
import type { CoverChoice } from './types'

/** `field: 'cover'` mostra a mensagem junto ao campo da capa em vez do alerta do formulário. */
export type NewTripSubmitResult = { ok: true } | { ok: false; message: string; field?: 'cover' }

type NewTripFormProps = {
  onSubmit: (values: TripFormValues, cover: CoverChoice | null) => Promise<NewTripSubmitResult>
  /** Serviço do Unsplash. Padrão: o real (ou `null` sem chave). */
  unsplash?: UnsplashService | null
}

/** Formulário de nova viagem. A gravação fica com quem o usa (`onSubmit`). */
export function NewTripForm({ onSubmit, unsplash: unsplashProp }: NewTripFormProps) {
  const [unsplash] = useState<UnsplashService | null>(() =>
    unsplashProp === undefined ? getUnsplashService() : unsplashProp,
  )
  const [cover, setCover] = useState<CoverChoice | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [coverError, setCoverError] = useState<string | null>(null)
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<TripFormInput, unknown, TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: TRIP_FORM_DEFAULTS,
  })

  const { field: destination } = useController({ name: 'destination', control })
  const { field: startDate } = useController({ name: 'startDate', control })
  const { field: endDate } = useController({ name: 'endDate', control })

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    setCoverError(null)
    const result = await onSubmit(values, cover)
    if (!result.ok) {
      if (result.field === 'cover') setCoverError(result.message)
      else setFormError(result.message)
      return
    }
    // Diretriz do Unsplash: registra a "descarga" só da foto efetivamente usada, após salvar.
    if (cover?.kind === 'unsplash') void unsplash?.trackDownload(cover.photo)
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
          <DestinationField
            {...control}
            name={destination.name}
            value={destination.value}
            onChange={destination.onChange}
            onBlur={destination.onBlur}
            inputRef={destination.ref}
          />
        )}
      </FormField>

      <FormField
        id="viagem-datas"
        label="Datas"
        hint="Escolha a ida e a volta no calendário."
        error={errors.startDate?.message ?? errors.endDate?.message}
      >
        {(control) => (
          <DateRangeField
            {...control}
            buttonRef={(element) => {
              startDate.ref(element)
              endDate.ref(element)
            }}
            start={startDate.value}
            end={endDate.value}
            disabled={isSubmitting}
            onChange={(start, end) => {
              startDate.onChange(start)
              endDate.onChange(end)
            }}
            onBlur={() => {
              startDate.onBlur()
              endDate.onBlur()
            }}
          />
        )}
      </FormField>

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

      <CoverPicker
        value={cover}
        onChange={(next) => {
          setCoverError(null)
          setCover(next)
        }}
        disabled={isSubmitting}
        unsplash={unsplash}
        externalError={coverError}
      />

      <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="submit" size="lg" disabled={isSubmitting} className="w-full sm:w-auto">
          {isSubmitting ? 'Criando viagem…' : 'Criar viagem'}
        </Button>
      </div>
    </form>
  )
}
