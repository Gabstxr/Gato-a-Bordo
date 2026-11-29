import { zodResolver } from '@hookform/resolvers/zod'
import { AlertTriangle, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Modal } from '@/components/modal'
import { TimeInput } from '@/components/time-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { findTimeConflicts, type TimedItem } from '@/features/itinerary/data/itinerary-conflicts'
import { endsNextDay } from '@/features/itinerary/data/itinerary-days'
import { ITINERARY_KIND_LABELS, ITINERARY_KINDS } from '@/features/itinerary/data/itinerary-kinds'
import {
  DURATION_SHORTCUTS,
  addMinutesToTime,
  durationMinutes,
  formatDuration,
} from '@/features/itinerary/data/itinerary-time'
import type { PlaceView } from '@/features/places/data/place-mapper'
import type { PlaceSubmitResult } from '@/features/places/ui/place-form'
import type { PlaceFormValues } from '@/features/places/ui/place-form-schema'
import { QuickPlaceForm } from '@/features/places/ui/quick-place-form'
import type { PointsOfInterestService } from '@/lib/google-places'

import {
  ITINERARY_BOOKING_REF_MAX,
  ITINERARY_LOCATION_MAX,
  ITINERARY_NOTES_MAX,
  ITINERARY_KIND_LABEL_MAX,
  ITINERARY_TITLE_MAX,
  NEW_KIND,
  customKindValue,
  itineraryFormSchema,
  type ItineraryFormValues,
} from './itinerary-form-schema'

export type ItinerarySubmitResult = { ok: true } | { ok: false; message: string }

/** O que o select de lugar precisa de cada lugar salvo. */
export type PlaceOption = Pick<PlaceView, 'id' | 'name'>

export type CreatePlaceResult = { ok: true; place: PlaceOption } | { ok: false; message: string }

export interface DayOption {
  day: string
  label: string
}

type ItineraryItemFormProps = {
  initialValues: ItineraryFormValues
  /** Dias da viagem (e, na edição de um item fora das datas, o dia atual dele). */
  dayOptions: readonly DayOption[]
  places: readonly PlaceOption[]
  /** Tipos personalizados já usados na viagem (aparecem no select de tipo). */
  customKinds: readonly string[]
  /** Itens já no roteiro, para avisar de horários que se sobrepõem. */
  otherItems: readonly TimedItem[]
  /** Id do item em edição (fica fora da checagem); `null` ao criar. */
  itemId: string | null
  /** Cria um lugar sem sair do formulário (modal); o novo lugar já fica escolhido. */
  onCreatePlace: (values: PlaceFormValues) => Promise<CreatePlaceResult>
  /** Busca do Google no modal de lugar novo; `null` = preenchimento manual. */
  points: PointsOfInterestService | null
  /** Destino da viagem: contexto da busca no Google. */
  destination?: string | undefined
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
  customKinds,
  otherItems,
  itemId,
  onCreatePlace,
  points,
  destination,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: ItineraryItemFormProps) {
  const [formError, setFormError] = useState<string | null>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)
  const placeSelectRef = useRef<HTMLSelectElement | null>(null)
  const [creatingPlace, setCreatingPlace] = useState(false)
  // Lugares criados aqui aparecem no select antes de a lista da viagem recarregar.
  const [createdPlaces, setCreatedPlaces] = useState<PlaceOption[]>([])
  const pickPlaceIdRef = useRef<string | null>(null)
  const placeOptions = [
    ...places,
    ...createdPlaces.filter((created) => !places.some((place) => place.id === created.id)),
  ]

  const {
    register,
    handleSubmit,
    control,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ItineraryFormValues>({
    resolver: zodResolver(itineraryFormSchema),
    defaultValues: initialValues,
  })
  const placeId = useWatch({ control, name: 'placeId' })
  const startsAt = useWatch({ control, name: 'startsAt' })
  const endsAt = useWatch({ control, name: 'endsAt' })
  const day = useWatch({ control, name: 'day' })
  const kind = useWatch({ control, name: 'kind' })
  const notesLength = useWatch({ control, name: 'notes' }).length
  const startOrNull = startsAt === '' ? null : startsAt
  const endOrNull = endsAt === '' ? null : endsAt
  const nextDay = endsNextDay(startOrNull, endOrNull)
  const duration = durationMinutes(startOrNull, endOrNull)
  const conflicts = findTimeConflicts(
    { id: itemId, day, startsAt: startOrNull, endsAt: endOrNull },
    otherItems,
  )

  function applyDuration(minutes: number) {
    const end = addMinutesToTime(startsAt, minutes)
    if (!end) return
    setValue('endsAt', end.time, { shouldDirty: true, shouldValidate: isSubmitted })
  }

  function clearTimes() {
    setValue('startsAt', '', { shouldDirty: true })
    setValue('endsAt', '', { shouldDirty: true })
    clearErrors(['startsAt', 'endsAt'])
  }

  useEffect(() => {
    if (formError) formErrorRef.current?.focus()
  }, [formError])

  // O lugar recém-criado só pode ser escolhido depois que a opção dele existir no select.
  useEffect(() => {
    const id = pickPlaceIdRef.current
    if (id === null) return
    pickPlaceIdRef.current = null
    setValue('placeId', id, { shouldDirty: true, shouldValidate: isSubmitted })
  }, [createdPlaces, setValue, isSubmitted])

  async function createPlace(values: PlaceFormValues): Promise<PlaceSubmitResult> {
    const result = await onCreatePlace(values)
    if (!result.ok) return result
    setCreatedPlaces((current) => [...current, result.place])
    pickPlaceIdRef.current = result.place.id
    setCreatingPlace(false)
    return { ok: true }
  }

  const placeField = register('placeId')

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const result = await onSubmit(values)
    if (!result.ok) setFormError(result.message)
  })

  return (
    <>
      <form noValidate onSubmit={submit} aria-busy={isSubmitting} className="flex flex-col gap-6">
        <FormField id="roteiro-titulo" label="Título" error={errors.title?.message}>
          {(field) => (
            <Input
              {...field}
              {...register('title')}
              maxLength={ITINERARY_TITLE_MAX}
              autoComplete="off"
              placeholder="Ex.: Passeio de barco ao pôr do sol"
            />
          )}
        </FormField>

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField id="roteiro-tipo" label="Tipo" error={errors.kind?.message}>
            {(field) => (
              <NativeSelect {...field} {...register('kind')}>
                {ITINERARY_KINDS.map((fixed) => (
                  <option key={fixed} value={fixed}>
                    {ITINERARY_KIND_LABELS[fixed]}
                  </option>
                ))}
                {customKinds.length > 0 ? (
                  <optgroup label="Criados nesta viagem">
                    {customKinds.map((label) => (
                      <option key={label} value={customKindValue(label)}>
                        {label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                <option value={NEW_KIND}>Novo tipo…</option>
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

        {kind === NEW_KIND ? (
          <FormField
            id="roteiro-tipo-novo"
            label="Nome do tipo novo"
            hint="Fica disponível para os outros itens desta viagem. Ex.: Show, Mergulho."
            error={errors.newKind?.message}
          >
            {(field) => (
              <Input
                {...field}
                {...register('newKind')}
                maxLength={ITINERARY_KIND_LABEL_MAX}
                autoComplete="off"
              />
            )}
          </FormField>
        ) : null}

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-2">
            <FormField id="roteiro-inicio" label="Início" optional error={errors.startsAt?.message}>
              {(field) => <TimeInput {...field} {...register('startsAt')} />}
            </FormField>

            <FormField
              id="roteiro-fim"
              label="Fim"
              optional
              error={errors.endsAt?.message}
              hint={
                nextDay ? 'O fim é antes do início: termina no dia seguinte (+1 dia).' : undefined
              }
            >
              {(field) => <TimeInput {...field} {...register('endsAt')} />}
            </FormField>
          </div>

          {conflicts.length > 0 ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-md border border-terracotta-deco/60 bg-terracotta-soft px-3 py-2 text-sm text-secondary-foreground"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-terracotta"
              />
              <span>
                Este horário bate com {conflicts.map(describeConflict).join(', ')}. Dá para salvar
                assim, mas confira se as duas coisas cabem.
              </span>
            </p>
          ) : null}

          {startsAt !== '' || endsAt !== '' ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {startsAt !== '' ? (
                <div
                  role="group"
                  aria-label="Duração"
                  className="flex flex-wrap items-center gap-2"
                >
                  {DURATION_SHORTCUTS.map((shortcut) => (
                    <Button
                      key={shortcut.minutes}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      onClick={() => {
                        applyDuration(shortcut.minutes)
                      }}
                    >
                      {shortcut.label}
                    </Button>
                  ))}
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
                onClick={clearTimes}
              >
                Limpar horário
              </Button>
              {duration !== null ? (
                <p className="text-sm text-muted-foreground tabular-nums">
                  Duração: {formatDuration(duration)}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        <FormField
          id="roteiro-lugar"
          label="Lugar salvo"
          optional
          error={errors.placeId?.message}
          hint={
            <span className="flex flex-wrap items-center gap-x-3">
              <span>Escolha um lugar da aba Lugares.</span>
              <Button
                type="button"
                variant="link"
                size="inline"
                className="min-h-11 text-xs"
                onClick={() => {
                  setCreatingPlace(true)
                }}
              >
                <Plus aria-hidden="true" />
                Criar lugar novo
              </Button>
            </span>
          }
        >
          {(field) => (
            <NativeSelect
              {...field}
              {...placeField}
              ref={(node) => {
                placeSelectRef.current = node
                placeField.ref(node)
              }}
            >
              <option value="">Nenhum</option>
              {placeOptions.map((place) => (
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

      {creatingPlace ? (
        <Modal
          title="Lugar novo"
          subtitle="Fica salvo na aba Lugares e já entra neste item."
          returnFocusTo={() => placeSelectRef.current}
          onClose={() => {
            setCreatingPlace(false)
          }}
        >
          <QuickPlaceForm
            points={points}
            destination={destination}
            onSubmit={createPlace}
            onCancel={() => {
              setCreatingPlace(false)
            }}
          />
        </Modal>
      ) : null}
    </>
  )
}

/** "“Museu” (09:00–11:00)" ou "“Jantar” (20:00)". */
function describeConflict(item: TimedItem): string {
  const range = item.endsAt ? `${item.startsAt ?? ''}–${item.endsAt}` : (item.startsAt ?? '')
  return `“${item.title}” (${range})`
}
