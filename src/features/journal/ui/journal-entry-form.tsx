import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'

import { FormAlert } from '@/components/form-alert'
import { FormField } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { UnsavedChangesGuard } from '@/components/unsaved-changes-guard'
import { imagesFromClipboard } from '@/lib/clipboard-images'
import { scrollToFirstError } from '@/lib/scroll-to-error'

import {
  createJournalFormSchema,
  journalDayOptions,
  JOURNAL_BODY_MAX,
  JOURNAL_TITLE_MAX,
  type JournalDayWindow,
  type JournalFormValues,
} from './journal-form-schema'
import { JournalPhotoPicker } from './journal-photo-picker'
import { useJournalPhotoSelection } from './use-journal-photo-selection'

export type JournalSubmitResult = { ok: true } | { ok: false; message: string }

/** O que o formulário entrega ao salvar, além dos textos. */
export interface JournalSubmitPhotos {
  /** Fotos novas a enviar. */
  files: File[]
  /** Fotos salvas que a pessoa tirou da entrada. */
  removedPaths: string[]
  /** "Enviando foto `done` de `total`". */
  onProgress: (done: number, total: number) => void
}

type JournalEntryFormProps = {
  initialValues: JournalFormValues
  /** Editando uma entrada existente: o dia gravado continua valendo mesmo fora da janela. */
  editing: boolean
  dayWindow: JournalDayWindow | null
  /** Fotos já salvas (edição), com a URL assinada quando houver. */
  existingPhotos: readonly { path: string; url: string | null }[]
  /** Uma foto salva não carregou (a URL assinada pode ter expirado). */
  onExistingPhotoError?: ((path: string) => void) | undefined
  submitLabel: string
  submittingLabel: string
  cancelTo: string
  /** A gravação fica com quem usa o formulário. */
  onSubmit: (values: JournalFormValues, photos: JournalSubmitPhotos) => Promise<JournalSubmitResult>
}

/** Formulário de entrada do diário (criar e editar): dia, título, texto e fotos. */
export function JournalEntryForm({
  initialValues,
  editing,
  dayWindow,
  existingPhotos,
  onExistingPhotoError,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: JournalEntryFormProps) {
  const savedDay = editing ? initialValues.day : undefined
  const schema = useMemo(() => createJournalFormSchema(dayWindow, savedDay), [dayWindow, savedDay])
  const dayOptions = useMemo(() => journalDayOptions(dayWindow, savedDay), [dayWindow, savedDay])
  const [formError, setFormError] = useState<string | null>(null)
  const [removedPaths, setRemovedPaths] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const formErrorRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLDivElement>(null)

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<JournalFormValues>({
    resolver: zodResolver(schema),
    shouldFocusError: false,
    defaultValues: initialValues,
  })
  const bodyLength = useWatch({ control, name: 'body' }).length

  const keptExisting = existingPhotos.filter((photo) => !removedPaths.includes(photo.path))
  const selection = useJournalPhotoSelection(keptExisting.length)
  const busy = isSubmitting || progress !== null

  useEffect(() => {
    if (formError) formErrorRef.current?.focus()
  }, [formError])

  function handlePaste(event: ClipboardEvent<HTMLFormElement>) {
    if (busy) return
    const images = imagesFromClipboard(event.clipboardData)
    // Texto colado (no título ou no texto) segue o fluxo normal.
    if (images.length === 0) return
    event.preventDefault()
    selection.add(images)
  }

  function removeExisting(path: string) {
    setRemovedPaths((current) => [...current, path])
    selection.announceRemoval()
    groupRef.current?.focus()
  }

  function removePicked(key: string) {
    selection.remove(key)
    groupRef.current?.focus()
  }

  const submit = handleSubmit(
    async (values) => {
      setFormError(null)
      try {
        const result = await onSubmit(values, {
          files: selection.picked.map((photo) => photo.file),
          removedPaths,
          onProgress: (done, total) => {
            setProgress({ done, total })
          },
        })
        if (!result.ok) setFormError(result.message)
      } finally {
        setProgress(null)
      }
    },
    (errors, event) => {
      scrollToFirstError(errors, event)
    },
  )

  const savingLabel =
    progress === null || progress.total === 0
      ? submittingLabel
      : `Enviando fotos ${String(progress.done)} de ${String(progress.total)}…`

  return (
    <form
      noValidate
      onSubmit={submit}
      onPaste={handlePaste}
      aria-busy={busy}
      className="flex flex-col gap-6"
    >
      <UnsavedChangesGuard
        when={isDirty || selection.picked.length > 0 || removedPaths.length > 0}
        submitting={isSubmitting}
      />
      <FormField
        id="diario-dia"
        label="Dia"
        hint={dayWindow ? 'Só os dias da viagem.' : 'O dia a que a memória pertence.'}
        error={errors.day?.message}
      >
        {(field) =>
          dayOptions.length > 0 ? (
            <NativeSelect {...field} {...register('day')}>
              {dayOptions.map((option) => (
                <option key={option.day} value={option.day}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <Input {...field} {...register('day')} type="date" />
          )
        }
      </FormField>

      <FormField id="diario-titulo" label="Título" optional error={errors.title?.message}>
        {(field) => (
          <Input
            {...field}
            {...register('title')}
            maxLength={JOURNAL_TITLE_MAX}
            autoComplete="off"
            placeholder="Ex.: O pôr do sol no mirante"
          />
        )}
      </FormField>

      <FormField
        id="diario-texto"
        label="Memória"
        hint={`${String(bodyLength)} de ${String(JOURNAL_BODY_MAX)} caracteres`}
        error={errors.body?.message}
      >
        {(field) => (
          <Textarea
            {...field}
            {...register('body')}
            rows={8}
            placeholder="O que aconteceu? O que não dá para esquecer?"
          />
        )}
      </FormField>

      <JournalPhotoPicker
        existing={keptExisting}
        picked={selection.picked}
        slots={selection.slots}
        error={selection.error}
        notice={selection.notice}
        disabled={busy}
        onAddFiles={selection.add}
        onRemovePicked={removePicked}
        onRemoveExisting={removeExisting}
        onExistingPhotoError={onExistingPhotoError}
        groupRef={groupRef}
      />

      {formError ? (
        <div ref={formErrorRef} tabIndex={-1} className="outline-none">
          <FormAlert>{formError}</FormAlert>
        </div>
      ) : null}

      <p role="status" className="sr-only">
        {progress === null ? '' : savingLabel}
      </p>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
          <Link to={cancelTo}>Cancelar</Link>
        </Button>
        <Button type="submit" size="lg" disabled={busy} className="w-full sm:w-auto">
          {busy ? savingLabel : submitLabel}
        </Button>
      </div>
    </form>
  )
}
