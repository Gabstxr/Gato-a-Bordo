import { MapPin } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type Ref,
} from 'react'

import { Input } from '@/components/ui/input'
import {
  getPlacesService,
  reportPlacesError,
  type PlaceSuggestion,
  type PlacesService,
} from '@/lib/google-places'
import { cn } from '@/lib/utils'

const DEBOUNCE_MS = 250
const MIN_CHARS = 2
const MAX_LENGTH = 120

type DestinationFieldProps = {
  id: string
  name?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  inputRef?: Ref<HTMLInputElement>
  'aria-describedby'?: string | undefined
  'aria-invalid'?: boolean
  /** Serviço de sugestões. Padrão: Google Places (ou `null` sem chave = texto livre). */
  places?: PlacesService | null
}

/**
 * Campo de destino com sugestões de cidades (padrão ARIA combobox + listbox). Sem serviço de
 * sugestões, ou se ele falhar, funciona como um campo de texto livre, sem mensagem de erro.
 */
export function DestinationField({
  id,
  name,
  value,
  onChange,
  onBlur,
  inputRef,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  places: placesProp,
}: DestinationFieldProps) {
  const listId = useId()
  // `undefined` = padrão; `null` = sem sugestões. Resolvido uma vez por montagem.
  const [places] = useState<PlacesService | null>(() =>
    placesProp === undefined ? getPlacesService() : placesProp,
  )
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [announcement, setAnnouncement] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestId = useRef(0)
  const unavailable = useRef(false)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
      requestId.current += 1
    },
    [],
  )

  function close() {
    if (timer.current) clearTimeout(timer.current)
    // Invalida buscas em andamento: respostas atrasadas não reabrem a lista.
    requestId.current += 1
    setOpen(false)
    setActiveIndex(-1)
    setSuggestions([])
    setAnnouncement('')
  }

  function search(text: string) {
    if (!places || unavailable.current) return
    const request = ++requestId.current
    places
      .suggest(text)
      .then((found) => {
        if (request !== requestId.current) return
        setSuggestions(found)
        setActiveIndex(-1)
        setOpen(found.length > 0)
        setAnnouncement(
          found.length === 0
            ? 'Nenhuma sugestão. Você pode digitar o destino livremente.'
            : found.length === 1
              ? '1 sugestão disponível. Use as setas para navegar e Enter para escolher.'
              : `${String(found.length)} sugestões disponíveis. Use as setas para navegar e Enter para escolher.`,
        )
      })
      .catch((error: unknown) => {
        if (request !== requestId.current) return
        // Falha silenciosa: o campo segue como texto livre e não tentamos de novo nesta tela.
        unavailable.current = true
        reportPlacesError(error)
        close()
      })
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const text = event.target.value
    onChange(text)
    if (timer.current) clearTimeout(timer.current)
    const query = text.trim()
    if (!places || query.length < MIN_CHARS) {
      close()
      return
    }
    timer.current = setTimeout(() => {
      search(query)
    }, DEBOUNCE_MS)
  }

  function choose(suggestion: PlaceSuggestion) {
    onChange(suggestion.label.slice(0, MAX_LENGTH))
    places?.endSession()
    close()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return
    const last = suggestions.length - 1
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex((index) => (index >= last ? 0 : index + 1))
        break
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex((index) => (index <= 0 ? last : index - 1))
        break
      case 'Enter': {
        const active = suggestions[activeIndex]
        // Sem opção ativa, Enter envia o formulário normalmente.
        if (active) {
          event.preventDefault()
          choose(active)
        }
        break
      }
      case 'Escape':
        event.preventDefault()
        close()
        break
      default:
        break
    }
  }

  const expanded = open && suggestions.length > 0
  const optionId = (index: number) => `${listId}-opcao-${String(index)}`

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        ref={inputRef}
        value={value}
        maxLength={MAX_LENGTH}
        autoComplete="off"
        placeholder="Ex.: Lisboa, Portugal"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          close()
          onBlur?.()
        }}
      />
      {expanded ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Sugestões de destino"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.id}
              id={optionId(index)}
              role="option"
              aria-selected={index === activeIndex}
              // mousedown (e não click) mantém o foco no campo e evita o blur que fecharia a lista.
              onMouseDown={(event) => {
                event.preventDefault()
                choose(suggestion)
              }}
              onMouseMove={() => {
                setActiveIndex(index)
              }}
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-[0.9375rem]',
                index === activeIndex && 'bg-accent text-accent-foreground',
              )}
            >
              <MapPin
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
                strokeWidth={1.5}
              />
              {suggestion.label}
            </li>
          ))}
        </ul>
      ) : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  )
}
