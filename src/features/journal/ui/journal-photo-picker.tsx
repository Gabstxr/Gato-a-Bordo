import { ImagePlus, X } from 'lucide-react'
import { useId, useRef, useState, type DragEvent, type RefObject } from 'react'

import { Button } from '@/components/ui/button'
import { MAX_JOURNAL_PHOTOS } from '@/features/journal/data/journal-photos'
import { cn } from '@/lib/utils'

import type { PickedPhoto } from './use-journal-photo-selection'

export interface ExistingPhoto {
  path: string
  /** `null` = não foi possível assinar; ausente = ainda carregando (tratado como `null`). */
  url: string | null
}

type JournalPhotoPickerProps = {
  /** Fotos já salvas na entrada (edição) que continuam nela. */
  existing: readonly ExistingPhoto[]
  picked: readonly PickedPhoto[]
  /** Vagas restantes (6 − fotos atuais). */
  slots: number
  error: string | null
  notice: string
  disabled: boolean
  onAddFiles: (files: File[]) => void
  onRemovePicked: (key: string) => void
  onRemoveExisting: (path: string) => void
  /** Uma foto salva não carregou (URL possivelmente expirada). */
  onExistingPhotoError?: ((path: string) => void) | undefined
  /** Recebe o elemento do grupo, para devolver o foco depois de remover. */
  groupRef: RefObject<HTMLDivElement | null>
}

/**
 * Fotos da entrada: escolher, arrastar e soltar (a colagem é tratada pelo formulário). Mostra o
 * que já está salvo e as novas, com prévia, remoção e a mensagem de limite.
 */
export function JournalPhotoPicker({
  existing,
  picked,
  slots,
  error,
  notice,
  disabled,
  onAddFiles,
  onRemovePicked,
  onRemoveExisting,
  onExistingPhotoError,
  groupRef,
}: JournalPhotoPickerProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const total = existing.length + picked.length
  const full = slots <= 0
  const hintId = `${id}-dica`
  const errorId = `${id}-erro`
  const titleId = `${id}-titulo`

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    onAddFiles(Array.from(event.dataTransfer.files))
  }

  return (
    <div
      ref={groupRef}
      role="group"
      aria-labelledby={titleId}
      tabIndex={-1}
      className="flex flex-col gap-2 outline-none"
    >
      <span id={titleId} className="text-sm font-medium text-foreground">
        Fotos <span className="font-normal text-muted-foreground">(opcional)</span>
      </span>

      <label
        htmlFor={id}
        onDragOver={(event) => {
          event.preventDefault()
          if (!disabled) setDragging(true)
        }}
        onDragLeave={() => {
          setDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          'flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-card/60 px-4 py-5 text-center text-sm text-muted-foreground transition-colors hover:bg-accent/50 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring',
          dragging && 'border-primary-ink bg-primary-soft text-foreground',
          (disabled || full) && 'cursor-not-allowed opacity-60',
        )}
      >
        <ImagePlus
          aria-hidden="true"
          className="size-5 shrink-0 text-primary-ink"
          strokeWidth={1.5}
        />
        <span className="font-medium text-foreground">
          {full ? 'Limite de fotos atingido' : 'Adicionar fotos'}
        </span>
        <span className="text-xs">ou arraste e solte aqui · cole com Ctrl+V</span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={disabled || full}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            onAddFiles(Array.from(event.target.files ?? []))
            // Permite escolher o mesmo arquivo de novo depois de removê-lo.
            event.target.value = ''
          }}
        />
      </label>
      <p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
        JPEG, PNG ou WebP, até 8 MB cada. {String(total)} de {String(MAX_JOURNAL_PHOTOS)} fotos.
      </p>

      {total > 0 ? (
        <ul aria-label="Fotos da entrada" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {existing.map((photo, index) => (
            <li
              key={photo.path}
              className="relative overflow-hidden rounded-md border border-border"
            >
              {photo.url ? (
                <img
                  src={photo.url}
                  alt={`Foto salva ${String(index + 1)}`}
                  loading="lazy"
                  onError={() => {
                    onExistingPhotoError?.(photo.path)
                  }}
                  className="aspect-square w-full object-cover"
                />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center bg-card/60 p-2 text-center text-xs text-muted-foreground">
                  Foto salva {index + 1}
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="absolute top-1 right-1"
                disabled={disabled}
                onClick={() => {
                  onRemoveExisting(photo.path)
                }}
              >
                <X aria-hidden="true" />
                <span className="sr-only">Remover a foto salva {index + 1}</span>
              </Button>
            </li>
          ))}
          {picked.map((photo, index) => (
            <li
              key={photo.key}
              className="relative overflow-hidden rounded-md border border-border"
            >
              <img
                src={photo.url}
                alt={`Pré-visualização de ${photo.file.name}`}
                className="aspect-square w-full object-cover"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="absolute top-1 right-1"
                disabled={disabled}
                onClick={() => {
                  onRemovePicked(photo.key)
                }}
              >
                <X aria-hidden="true" />
                <span className="sr-only">
                  Remover a foto nova {index + 1}: {photo.file.name}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <p role="status" className="sr-only">
        {notice}
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
