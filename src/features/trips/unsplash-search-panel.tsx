import { Check, Search } from 'lucide-react'
import { useId, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { reportError } from '@/lib/report-error'
import type { UnsplashPhoto, UnsplashService } from '@/lib/unsplash'
import { cn } from '@/lib/utils'

type UnsplashSearchPanelProps = {
  service: UnsplashService
  /** Foto atualmente escolhida como capa (destacada na grade). */
  selectedId?: string | undefined
  onSelect: (photo: UnsplashPhoto) => void
  disabled?: boolean
}

type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'error'; query: string }
  | { status: 'done'; query: string; photos: UnsplashPhoto[]; page: number; totalPages: number }

/** Busca de fotos no Unsplash (paisagem) e grade de resultados para escolher a capa. */
export function UnsplashSearchPanel({
  service,
  selectedId,
  onSelect,
  disabled = false,
}: UnsplashSearchPanelProps) {
  const id = useId()
  const [text, setText] = useState('')
  const [state, setState] = useState<SearchState>({ status: 'idle' })
  const [loadingMore, setLoadingMore] = useState(false)
  const request = useRef(0)

  function run(query: string, page: number, previous: UnsplashPhoto[]) {
    const current = ++request.current
    if (page === 1) setState({ status: 'loading', query })
    else setLoadingMore(true)
    service
      .search(query, page)
      .then((result) => {
        if (current !== request.current) return
        setLoadingMore(false)
        setState({
          status: 'done',
          query,
          photos: [...previous, ...result.photos],
          page,
          totalPages: result.totalPages,
        })
      })
      .catch((error: unknown) => {
        if (current !== request.current) return
        reportError(error, 'unsplash:search')
        setLoadingMore(false)
        setState({ status: 'error', query })
      })
  }

  function submit() {
    const query = text.trim()
    if (query.length === 0) return
    run(query, 1, [])
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Não é um <form>: este painel fica dentro do formulário da viagem. */}
      <div role="search" className="flex gap-2">
        <Input
          id={`${id}-busca`}
          type="search"
          aria-label="Buscar fotos no Unsplash"
          placeholder="Ex.: Lisboa, praia, montanha"
          value={text}
          disabled={disabled}
          maxLength={80}
          onChange={(event) => {
            setText(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              submit()
            }
          }}
        />
        <Button
          type="button"
          size="lg"
          variant="secondary"
          disabled={disabled || text.trim().length === 0}
          onClick={submit}
        >
          <Search aria-hidden="true" />
          Buscar
        </Button>
      </div>

      <div aria-live="polite">
        {state.status === 'idle' ? (
          <p className="text-sm text-muted-foreground">
            Busque uma foto em paisagem para usar como capa.
          </p>
        ) : null}

        {state.status === 'loading' ? (
          <div>
            <p className="sr-only">Buscando fotos…</p>
            <div aria-hidden="true" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="aspect-[3/2]" />
              ))}
            </div>
          </div>
        ) : null}

        {state.status === 'error' ? (
          <div className="flex flex-col items-start gap-2 text-sm">
            <p className="text-destructive">
              Não foi possível buscar fotos agora. Você ainda pode enviar uma imagem sua.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                run(state.query, 1, [])
              }}
            >
              Tentar de novo
            </Button>
          </div>
        ) : null}

        {state.status === 'done' && state.photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma foto encontrada para “{state.query}”. Tente outra palavra.
          </p>
        ) : null}

        {state.status === 'done' && state.photos.length > 0 ? (
          <div className="flex flex-col gap-3">
            <p className="sr-only">{`${String(state.photos.length)} fotos encontradas.`}</p>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {state.photos.map((photo) => {
                const selected = photo.id === selectedId
                return (
                  <li key={photo.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => {
                        onSelect(photo)
                      }}
                      className={cn(
                        'group relative block w-full overflow-hidden rounded-md border border-border text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                        selected && 'ring-2 ring-primary',
                      )}
                    >
                      <img
                        src={photo.thumbUrl}
                        alt={photo.description || `Foto de ${photo.photographerName}`}
                        loading="lazy"
                        className="aspect-[3/2] w-full object-cover"
                      />
                      {selected ? (
                        <span className="absolute top-2 right-2 inline-flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check aria-hidden="true" className="size-4" />
                        </span>
                      ) : null}
                      <span className="block truncate bg-card px-2 py-1.5 text-xs text-muted-foreground">
                        {photo.photographerName}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {state.page < state.totalPages ? (
              <Button
                type="button"
                variant="outline"
                className="self-start"
                disabled={loadingMore || disabled}
                onClick={() => {
                  run(state.query, state.page + 1, state.photos)
                }}
              >
                {loadingMore ? 'Carregando…' : 'Ver mais fotos'}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
