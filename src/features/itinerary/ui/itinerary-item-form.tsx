import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { endsNextDay } from '@/features/itinerary/data/itinerary-days'
import { ITINERARY_KIND_LABELS, ITINERARY_KINDS } from '@/features/itinerary/data/itinerary-kinds'
import type { PlaceView } from '@/features/places/data/place-mapper'

import {
  ITINERARY_BOOKING_REF_MAX,
  ITINERARY_LOCATION_MAX,
  ITINERARY_NOTES_MAX,
  ITINERARY_TITLE_MAX,
  itineraryFormSchema,
  type ItineraryFormValues,
} from './itinerary-form-schema'

export type ItinerarySubmitResult = { ok: true } | { ok: false; message: string }

export interface DayOption {
  day: string
  label: string
}

type ItineraryItemFormProps = {
  initialValues: ItineraryFormValues
  /** Dias da viagem (e, na edição de um item fora das datas, o dia atual dele). */
  dayOptions: readonly DayOption[]
  places: readonly PlaceView[]
  /** Destino do link "Salvar um lugar novo". */
  newPlaceTo: string
  submitLabel: string
  submittingLabel: string
  /** Para onde o "Cancelar" leva. */
  cancelTo: string
  /** A gravação fica com quem usa o formulário. */
  onSubmit: (values: ItineraryFormValues) => Promise<ItinerarySubmitResult>
}

/** Formulário de item do roteiro (criar e editar). */
export function ItineraryItemForm({
  initialValues,
  dayOptions,
  places,
  newPlaceTo,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: ItineraryItemFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ItineraryFormValues>({
    resolver: zodResolver(itineraryFormSchema),
    defaultValues: initialValues,
  })
  const placeId = useWatch({ control, name: 'placeId' })
  const startsAt = useWatch({ control, name: 'startsAt' })
  const endsAt = useWatch({ control, name: 'endsAt' })
  const notesLength = useWatch({ control, name: 'notes' }).length
  const nextDay = endsNextDay(startsAt === '' ? null : startsAt, endsAt === '' ? null : endsAt)

  useEffect(() => {
    if (formError) formErrorRef.current?.focus()
  }, [formError])

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <form noValidate onSubmit={submit} aria-busy={isSubmitting} className="flex flex-col gap-6">
      <FormField id="roteiro-titulo" label="Título" error={errors.title?.message}>
        {(field) => (
          <Input
            {...field}
            {...register('title')}
            maxLength={ITINERARY_TITLE_MAX}
            autoComplete="off"
            placeholder="Ex.: Voo para Lisboa"
          />
        )}
      </FormField>

      <div className="grid gap-6 sm:grid-cols-2">
        <FormField id="roteiro-tipo" label="Tipo" error={errors.kind?.message}>
          {(field) => (
            <NativeSelect {...field} {...register('kind')}>
              {ITINERARY_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {ITINERARY_KIND_LABELS[kind]}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>

        <FormField id="roteiro-dia" label="Dia" error={errors.day?.message}>
          {(field) => (
            <NativeSelect {...field} {...register('day')}>
              {dayOptions.map((option) => (
                <option key={option.day} value={option.day}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <FormField id="roteiro-inicio" label="Início" optional error={errors.startsAt?.message}>
          {(field) => <Input {...field} {...register('startsAt')} type="time" />}
        </FormField>

        <FormField
          id="roteiro-fim"
          label="Fim"
          optional
          error={errors.endsAt?.message}
          hint={nextDay ? 'O fim é antes do início: termina no dia seguinte (+1 dia).' : undefined}
        >
          {(field) => <Input {...field} {...register('endsAt')} type="time" />}
        </FormField>
      </div>

      <FormField
        id="roteiro-lugar"
        label="Lugar salvo"
        optional
        error={errors.placeId?.message}
        hint={
          <span className="flex flex-wrap items-center gap-x-3">
            <span>Escolha um lugar da aba Lugares.</span>
            <Button asChild variant="link" size="inline" className="min-h-11 text-xs">
              <Link to={newPlaceTo}>Salvar um lugar novo</Link>
            </Button>
          </span>
        }
      >
        {(field) => (
          <NativeSelect {...field} {...register('placeId')}>
            <option value="">Nenhum</option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>

      {placeId === '' ? (
        <FormField
          id="roteiro-local"
          label="Endereço ou local"
          optional
          error={errors.locationText?.message}
        >
          {(field) => (
            <Input
              {...field}
              {...register('locationText')}
              maxLength={ITINERARY_LOCATION_MAX}
              autoComplete="off"
            />
          )}
        </FormField>
      ) : null}

      <FormField
        id="roteiro-reserva"
        label="Código da reserva"
        optional
        error={errors.bookingRef?.message}
      >
        {(field) => (
          <Input
            {...field}
            {...register('bookingRef')}
            maxLength={ITINERARY_BOOKING_REF_MAX}
            autoComplete="off"
            className="font-mono"
          />
        )}
      </FormField>

      <FormField
        id="roteiro-notas"
        label="Observações"
        optional
        hint={`${String(notesLength)} de ${String(ITINERARY_NOTES_MAX)} caracteres`}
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
