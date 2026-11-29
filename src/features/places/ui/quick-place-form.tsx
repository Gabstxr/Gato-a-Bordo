import { zodResolver } from '@hookform/resolvers/zod'
import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { PLACE_CATEGORIES, PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import type { PointOfInterestDetails, PointsOfInterestService } from '@/lib/google-places'

import type { PlaceSubmitResult } from './place-form'
import {
  emptyPlaceValues,
  PLACE_ADDRESS_MAX,
  PLACE_AREA_MAX,
  PLACE_NAME_MAX,
  placeFormSchema,
  type PlaceFormValues,
} from './place-form-schema'
import { PlaceSearch } from './place-search'

type QuickPlaceFormProps = {
  /** Destino da viagem: contexto da busca no Google. */
  destination?: string | undefined
  /** Serviço de busca do Google; `null` = sem chave, preenchimento manual. */
  points: PointsOfInterestService | null
  onSubmit: (values: PlaceFormValues) => Promise<PlaceSubmitResult>
  onCancel: () => void
}

/**
 * Versão curta do formulário de lugar (busca, nome, categoria e endereço), para criar um lugar
 * sem sair de outra tela (ex.: num modal do Roteiro). Bairro e observações ficam para a aba
 * Lugares.
 */
export function QuickPlaceForm({ destination, points, onSubmit, onCancel }: QuickPlaceFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)
  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors, isSubmitting },
  } = useForm<PlaceFormValues>({
    resolver: zodResolver(placeFormSchema),
    defaultValues: emptyPlaceValues(),
  })
  const googlePlaceId = useWatch({ control, name: 'googlePlaceId' })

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

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <form noValidate onSubmit={submit} aria-busy={isSubmitting} className="flex flex-col gap-5">
      {points ? (
        <PlaceSearch
          id="lugar-rapido-busca"
          service={points}
          destination={destination}
          onPick={applyDetails}
        />
      ) : null}

      <FormField id="lugar-rapido-nome" label="Nome" error={errors.name?.message}>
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

      <FormField id="lugar-rapido-categoria" label="Categoria" error={errors.category?.message}>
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
        id="lugar-rapido-endereco"
        label="Endereço"
        optional
        error={errors.address?.message}
        hint={
          googlePlaceId ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="size-3.5 text-primary-ink" />
              Endereço e localização vindos do Google Maps.
            </span>
          ) : (
            'Bairro e observações você completa depois, na aba Lugares.'
          )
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

      {formError ? (
        <div ref={formErrorRef} tabIndex={-1} className="outline-none">
          <FormAlert>{formError}</FormAlert>
        </div>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Salvando…' : 'Salvar lugar'}
        </Button>
      </div>
    </form>
  )
}
