import { zodResolver } from '@hookform/resolvers/zod'
import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { UnsavedChangesGuard } from '@/components/unsaved-changes-guard'
import { PLACE_CATEGORIES, PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import type { PointOfInterestDetails, PointsOfInterestService } from '@/lib/google-places'
import { scrollToFirstError } from '@/lib/scroll-to-error'

import {
  PLACE_ADDRESS_MAX,
  PLACE_AREA_MAX,
  PLACE_NAME_MAX,
  PLACE_NOTES_MAX,
  placeFormSchema,
  type PlaceFormValues,
} from './place-form-schema'
import { PlaceSearch } from './place-search'

/** Informações do envio além dos valores. */
export interface PlaceSubmitMeta {
  /** A pessoa (ou a busca do Google) mexeu na categoria. */
  categoryChanged: boolean
}

export type PlaceSubmitResult = { ok: true } | { ok: false; message: string }

type PlaceFormProps = {
  initialValues: PlaceFormValues
  /** Destino da viagem: contexto da busca no Google. */
  destination?: string | undefined
  /** Serviço de busca do Google; `null` = sem chave, preenchimento manual. */
  points: PointsOfInterestService | null
  submitLabel: string
  submittingLabel: string
  /** Para onde o "Cancelar" leva. */
  cancelTo: string
  /** A gravação fica com quem usa o formulário. */
  onSubmit: (values: PlaceFormValues, meta: PlaceSubmitMeta) => Promise<PlaceSubmitResult>
}

/** Formulário de lugar (criar e editar), com busca opcional no Google. */
export function PlaceForm({
  initialValues,
  points,
  destination,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: PlaceFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isDirty, isSubmitting, dirtyFields },
  } = useForm<PlaceFormValues>({
    resolver: zodResolver(placeFormSchema),
    shouldFocusError: false,
    defaultValues: initialValues,
  })
  const googlePlaceId = useWatch({ control, name: 'googlePlaceId' })
  const notesLength = useWatch({ control, name: 'notes' }).length

  useEffect(() => {
    if (formError) formErrorRef.current?.focus()
  }, [formError])

  function applyDetails(details: PointOfInterestDetails) {
    const options = { shouldDirty: true, shouldValidate: true } as const
    setValue('name', details.name.slice(0, PLACE_NAME_MAX), options)
    setValue('address', (details.address ?? '').slice(0, PLACE_ADDRESS_MAX), options)
    setValue('area', (details.area ?? '').slice(0, PLACE_AREA_MAX), options)
    setValue('category', details.category, options)
    setValue('googlePlaceId', details.googlePlaceId, options)
    setValue('lat', details.lat, options)
    setValue('lng', details.lng, options)
  }

  function clearGoogleLink() {
    const options = { shouldDirty: true } as const
    setValue('googlePlaceId', null, options)
    setValue('lat', null, options)
    setValue('lng', null, options)
  }

  const submit = handleSubmit(
    async (values) => {
      setFormError(null)
      const result = await onSubmit(values, { categoryChanged: dirtyFields.category === true })
      if (!result.ok) setFormError(result.message)
    },
    (errors, event) => {
      scrollToFirstError(errors, event)
    },
  )

  return (
    <form noValidate onSubmit={submit} aria-busy={isSubmitting} className="flex flex-col gap-6">
      <UnsavedChangesGuard when={isDirty} submitting={isSubmitting} />
      {points ? (
        <PlaceSearch
          id="lugar-busca"
          service={points}
          destination={destination}
          onPick={applyDetails}
        />
      ) : null}

      <FormField id="lugar-nome" label="Nome" error={errors.name?.message}>
        {(field) => (
          <Input
            {...field}
            {...register('name')}
            maxLength={PLACE_NAME_MAX}
            autoComplete="off"
            placeholder="Ex.: Mercado da Ribeira"
          />
        )}
      </FormField>

      <FormField id="lugar-categoria" label="Categoria" error={errors.category?.message}>
        {(field) => (
          <NativeSelect {...field} {...register('category')}>
            {PLACE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {PLACE_CATEGORY_LABELS[category]}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>

      <FormField
        id="lugar-endereco"
        label="Endereço"
        optional
        error={errors.address?.message}
        hint={
          googlePlaceId ? (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" className="size-3.5 text-primary-ink" />
                Endereço e localização vindos do Google Maps.
              </span>
              <Button
                type="button"
                variant="link"
                size="inline"
                className="min-h-11 text-xs"
                onClick={clearGoogleLink}
              >
                Limpar
              </Button>
            </span>
          ) : undefined
        }
      >
        {(field) => (
          <Input
            {...field}
            {...register('address')}
            maxLength={PLACE_ADDRESS_MAX}
            autoComplete="off"
          />
        )}
      </FormField>

      <FormField
        id="lugar-area"
        label="Bairro ou cidade"
        optional
        hint="Agrupa os lugares na lista. Ex.: Alfama."
        error={errors.area?.message}
      >
        {(field) => (
          <Input {...field} {...register('area')} maxLength={PLACE_AREA_MAX} autoComplete="off" />
        )}
      </FormField>

      <FormField
        id="lugar-notas"
        label="Observações"
        optional
        hint={`${String(notesLength)} de ${String(PLACE_NOTES_MAX)} caracteres`}
        error={errors.notes?.message}
      >
        {(field) => <Textarea {...field} {...register('notes')} rows={4} />}
      </FormField>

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
  )
}
