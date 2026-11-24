import { ImagePlus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'

import { validateCoverFile } from './trip-form-schema'

type CoverPickerProps = {
  value: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}

/** Escolha opcional da foto de capa (JPEG/PNG/WebP até 5 MB), com pré-visualização. */
export function CoverPicker({ value, onChange, disabled = false }: CoverPickerProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null)
  // A prévia só vale para o arquivo atualmente escolhido.
  const previewUrl = preview && preview.file === value ? preview.url : null

  // Libera a URL temporária da prévia anterior (e ao desmontar).
  useEffect(() => {
    if (!preview) return
    return () => {
      URL.revokeObjectURL(preview.url)
    }
  }, [preview])

  const hintId = `${id}-dica`
  const errorId = `${id}-erro`

  function handleFile(file: File | undefined) {
    if (!file) return
    const message = validateCoverFile(file)
    if (message) {
      // Com uma foto válida já escolhida, deixa claro que ela continua valendo.
      setError(value ? `${message} A foto escolhida antes foi mantida.` : message)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setError(null)
    setPreview({ file, url: URL.createObjectURL(file) })
    onChange(file)
  }

  function clear() {
    setError(null)
    setPreview(null)
    onChange(null)
    if (inputRef.current) {
      inputRef.current.value = ''
      // O botão "Remover" some junto com a prévia: o foco volta para a escolha de foto.
      inputRef.current.focus()
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {/* Rótulo único do input: título + área clicável. */}
      <label htmlFor={id} className="group flex flex-col gap-2">
        <span className="text-sm font-medium text-foreground">
          Foto de capa <span className="font-normal text-muted-foreground">(opcional)</span>
        </span>
        {/* Separa as duas partes no nome acessível (sem efeito visual no flex). */}{' '}
        <span className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-dashed border-input bg-card/60 px-4 py-3 text-sm text-muted-foreground transition-colors group-has-[input:focus-visible]:outline-2 group-has-[input:focus-visible]:outline-offset-2 group-has-[input:focus-visible]:outline-ring hover:bg-accent/50">
          <ImagePlus
            aria-hidden="true"
            className="size-5 shrink-0 text-primary"
            strokeWidth={1.5}
          />
          {value ? 'Trocar a foto' : 'Escolher uma foto'}
        </span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={disabled}
          aria-describedby={error ? `${errorId} ${hintId}` : hintId}
          aria-invalid={Boolean(error)}
          onChange={(event) => handleFile(event.target.files?.[0])}
        />
      </label>

      {previewUrl && value ? (
        <figure className="relative overflow-hidden rounded-lg border border-border">
          <img
            src={previewUrl}
            alt="Pré-visualização da foto de capa escolhida"
            className="aspect-[16/9] w-full object-cover"
          />
          <figcaption className="flex items-center justify-between gap-3 bg-card px-4 py-2 text-xs text-muted-foreground">
            <span className="truncate">{value.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11"
              onClick={clear}
              disabled={disabled}
            >
              <X aria-hidden="true" />
              Remover
            </Button>
          </figcaption>
        </figure>
      ) : null}

      <p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
        JPEG, PNG ou WebP, até 5 MB. Aparece grande no topo da viagem.
      </p>
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
