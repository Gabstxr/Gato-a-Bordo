import { ImagePlus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'

import { UnsplashCredit } from '@/components/unsplash-credit'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getUnsplashService, type UnsplashPhoto, type UnsplashService } from '@/lib/unsplash'
import { cn } from '@/lib/utils'

import { validateCoverFile } from './trip-form-schema'
import type { CoverChoice } from './types'
import { UnsplashSearchPanel } from './unsplash-search-panel'

type CoverPickerProps = {
  value: CoverChoice | null
  onChange: (cover: CoverChoice | null) => void
  disabled?: boolean
  /** Serviço do Unsplash. Padrão: o real (ou `null` sem chave = a aba não aparece). */
  unsplash?: UnsplashService | null
}

/** Primeira imagem da área de transferência (print, cópia de imagem), se houver. */
function imageFromClipboard(data: DataTransfer | null): File | null {
  if (!data) return null
  const files = Array.from(data.files)
  const fromFiles = files.find((file) => file.type.startsWith('image/'))
  if (fromFiles) return fromFiles
  for (const item of Array.from(data.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  return null
}

/**
 * Foto de capa opcional, em estilo Notion: enviar arquivo (clicar, arrastar ou colar com Ctrl+V)
 * ou buscar no Unsplash. JPEG/PNG/WebP até 5 MB; sempre com pré-visualização.
 */
export function CoverPicker({
  value,
  onChange,
  disabled = false,
  unsplash: unsplashProp,
}: CoverPickerProps) {
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [unsplash] = useState<UnsplashService | null>(() =>
    unsplashProp === undefined ? getUnsplashService() : unsplashProp,
  )
  const [tab, setTab] = useState('upload')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [dragging, setDragging] = useState(false)
  const [preview, setPreview] = useState<{ file: File; url: string } | null>(null)
  const file = value?.kind === 'file' ? value.file : null
  // A prévia só vale para o arquivo atualmente escolhido.
  const previewUrl = preview && preview.file === file ? preview.url : null

  // Libera a URL temporária da prévia anterior (e ao desmontar).
  useEffect(() => {
    if (!preview) return
    return () => {
      URL.revokeObjectURL(preview.url)
    }
  }, [preview])

  const hintId = `${id}-dica`
  const errorId = `${id}-erro`
  const titleId = `${id}-titulo`

  function handleFile(chosen: File | undefined, source: 'escolhida' | 'colada' | 'solta') {
    if (!chosen) return
    const message = validateCoverFile(chosen)
    if (message) {
      // Com uma foto válida já escolhida, deixa claro que ela continua valendo.
      setError(value ? `${message} A foto escolhida antes foi mantida.` : message)
      setNotice('')
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    setError(null)
    setNotice(`Imagem ${source} como capa.`)
    setPreview({ file: chosen, url: URL.createObjectURL(chosen) })
    onChange({ kind: 'file', file: chosen })
  }

  function handleSelectPhoto(photo: UnsplashPhoto) {
    if (value?.kind === 'unsplash' && value.photo.id === photo.id) return
    setError(null)
    setNotice(`Foto de ${photo.photographerName} escolhida como capa.`)
    onChange({ kind: 'unsplash', photo })
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    if (disabled) return
    const image = imageFromClipboard(event.clipboardData)
    // Texto colado (ex.: na busca do Unsplash) segue o fluxo normal.
    if (!image) return
    event.preventDefault()
    handleFile(image, 'colada')
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragging(false)
    if (disabled) return
    handleFile(event.dataTransfer.files[0], 'solta')
  }

  function clear() {
    setError(null)
    setNotice('Capa removida.')
    setPreview(null)
    onChange(null)
    if (inputRef.current) inputRef.current.value = ''
    // O botão "Remover" some junto com a prévia: o foco volta para a aba ativa.
    const active = rootRef.current?.querySelector('[role="tab"][data-state="active"]')
    if (active instanceof HTMLElement) active.focus()
  }

  return (
    <div
      ref={rootRef}
      role="group"
      aria-labelledby={titleId}
      onPaste={handlePaste}
      className="flex flex-col gap-2"
    >
      <span id={titleId} className="text-sm font-medium text-foreground">
        Foto de capa <span className="font-normal text-muted-foreground">(opcional)</span>
      </span>

      <Tabs value={tab} onValueChange={setTab}>
        {unsplash ? (
          <TabsList aria-label="Origem da foto de capa">
            <TabsTrigger value="upload">Enviar imagem</TabsTrigger>
            <TabsTrigger value="unsplash">Buscar no Unsplash</TabsTrigger>
          </TabsList>
        ) : null}

        <TabsContent value="upload" className={cn(!unsplash && 'mt-0')}>
          {/* Rótulo único do input: título + área clicável, arrastável e que recebe Ctrl+V. */}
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
              'group flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input bg-card/60 px-4 py-5 text-center text-sm text-muted-foreground transition-colors hover:bg-accent/50 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring',
              dragging && 'border-primary bg-primary-soft text-foreground',
            )}
          >
            <ImagePlus
              aria-hidden="true"
              className="size-5 shrink-0 text-primary"
              strokeWidth={1.5}
            />
            <span className="font-medium text-foreground">
              {file ? 'Trocar a foto' : 'Escolher uma foto'}
            </span>
            <span className="text-xs">ou arraste e solte aqui · cole com Ctrl+V</span>
            <input
              ref={inputRef}
              id={id}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={disabled}
              aria-describedby={error ? `${errorId} ${hintId}` : hintId}
              aria-invalid={Boolean(error)}
              onChange={(event) => {
                handleFile(event.target.files?.[0], 'escolhida')
              }}
            />
          </label>
          <p id={hintId} className="mt-2 text-xs leading-relaxed text-muted-foreground">
            JPEG, PNG ou WebP, até 5 MB. Aparece grande no topo da viagem.
          </p>
        </TabsContent>

        {unsplash ? (
          <TabsContent value="unsplash">
            <UnsplashSearchPanel
              service={unsplash}
              selectedId={value?.kind === 'unsplash' ? value.photo.id : undefined}
              onSelect={handleSelectPhoto}
              disabled={disabled}
            />
          </TabsContent>
        ) : null}
      </Tabs>

      {value ? (
        <figure className="relative overflow-hidden rounded-lg border border-border">
          {file && previewUrl ? (
            <img
              src={previewUrl}
              alt="Pré-visualização da foto de capa escolhida"
              className="aspect-[16/9] w-full object-cover"
            />
          ) : null}
          {value.kind === 'unsplash' ? (
            <img
              src={value.photo.imageUrl}
              alt="Pré-visualização da foto de capa escolhida"
              className="aspect-[16/9] w-full object-cover"
            />
          ) : null}
          <figcaption className="flex items-center justify-between gap-3 bg-card px-4 py-2 text-xs text-muted-foreground">
            {value.kind === 'file' ? (
              <span className="truncate">{value.file.name}</span>
            ) : (
              <UnsplashCredit
                name={value.photo.photographerName}
                url={value.photo.photographerUrl}
              />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 shrink-0"
              onClick={clear}
              disabled={disabled}
            >
              <X aria-hidden="true" />
              Remover
            </Button>
          </figcaption>
        </figure>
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
