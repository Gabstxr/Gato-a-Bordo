import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useController, useForm } from 'react-hook-form'

import { CoverImage } from '@/components/cover-image'
import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { UnsavedChangesGuard } from '@/components/unsaved-changes-guard'
import { scrollToFirstError } from '@/lib/scroll-to-error'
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
import type { CoverChoice, TripCover } from './types'

/** `field: 'cover'` mostra a mensagem junto ao campo da capa em vez do alerta do formulário. */
export type TripFormSubmitResult = { ok: true } | { ok: false; message: string; field?: 'cover' }

type TripFormProps = {
  /**
   * `cover`: capa nova escolhida (ou `null`). `removeCover`: na edição, tirar a capa atual sem
   * pôr outra.
   */
  onSubmit: (
    values: TripFormValues,
    cover: CoverChoice | null,
    removeCover: boolean,
  ) => Promise<TripFormSubmitResult>
  /** Valores iniciais (edição). Padrão: formulário vazio, moeda BRL. */
  defaultValues?: TripFormInput
  /** Capa que a viagem já tem (edição): aparece com a opção de remover. */
  currentCover?: TripCover | undefined
  submitLabel?: string
  pendingLabel?: string
  /** Dica sob o campo de moeda (ex.: na edição, quando ela trava). */
  currencyHint?: string
  /** Serviço do Unsplash. Padrão: o real (ou `null` sem chave). */
  unsplash?: UnsplashService | null
}

/** Formulário de viagem (criar e editar). A gravação fica com quem o usa (`onSubmit`). */
export function TripForm({
  onSubmit,
  unsplash: unsplashProp,
  defaultValues = TRIP_FORM_DEFAULTS,
  currentCover,
  submitLabel = 'Criar viagem',
  pendingLabel = 'Criando viagem…',
  currencyHint,
}: TripFormProps) {
  const [unsplash] = useState<UnsplashService | null>(() =>
    unsplashProp === undefined ? getUnsplashService() : unsplashProp,
  )
  const [cover, setCover] = useState<CoverChoice | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [coverError, setCoverError] = useState<string | null>(null)
  const [removeCover, setRemoveCover] = useState(false)
  const {
    register,
    reset,
    control,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<TripFormInput, unknown, TripFormValues>({
    resolver: zodResolver(tripFormSchema),
    shouldFocusError: false,
    defaultValues,
  })

  const { field: destination } = useController({ name: 'destination', control })
  const { field: startDate } = useController({ name: 'startDate', control })
  const { field: endDate } = useController({ name: 'endDate', control })

  const submit = handleSubmit(
    async (values) => {
      setFormError(null)
      setCoverError(null)
      const result = await onSubmit(values, cover, removeCover && cover === null)
      if (!result.ok) {
        if (result.field === 'cover') {
          // Os campos já foram salvos; só a capa falhou.
          reset(values)
          setCoverError(result.message)
        } else setFormError(result.message)
        return
      }
      // Diretriz do Unsplash: registra a "descarga" só da foto efetivamente usada, após salvar.
      if (cover?.kind === 'unsplash') void unsplash?.trackDownload(cover.photo)
    },
    (errors, event) => {
      scrollToFirstError(errors, event)
    },
  )

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <UnsavedChangesGuard
        when={isDirty || cover !== null || removeCover}
        submitting={isSubmitting}
      />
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
        <FormField
          id="viagem-moeda"
          label="Moeda"
          hint={currencyHint}
          error={errors.currency?.message}
        >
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

      {currentCover && cover === null ? (
        <div className="flex flex-wrap items-center gap-4">
          {removeCover ? (
            <p className="text-sm text-muted-foreground">A capa atual será removida ao salvar.</p>
          ) : (
            <div className="w-40">
              <p className="text-sm font-medium">Capa atual</p>
              <CoverImage
                src={currentCover.url}
                credit={currentCover.kind === 'unsplash' ? currentCover.credit : undefined}
                alt="Capa atual da viagem"
                ratio="16/9"
                className="mt-2 rounded-md"
              />
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => {
              setRemoveCover((current) => !current)
            }}
          >
            {removeCover ? 'Manter a capa' : 'Remover capa'}
          </Button>
        </div>
      ) : null}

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
          {isSubmitting ? pendingLabel : submitLabel}
        </Button>
      </div>
    </form>
  )
}
