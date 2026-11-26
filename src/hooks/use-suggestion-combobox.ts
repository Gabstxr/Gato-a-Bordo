import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'

const DEBOUNCE_MS = 250
const MIN_CHARS = 2

type Options<T extends { id: string }> = {
  /** Busca as sugestões; `null` desliga o combobox (campo de texto livre). */
  search: ((query: string) => Promise<readonly T[]>) | null
  /** Chamado com a sugestão escolhida (a lista já foi fechada). */
  onChoose: (item: T) => void
  /** Anúncio (leitor de tela) quando a busca volta sem resultados. */
  emptyMessage: string
  /** Chamado uma vez se a busca falhar; depois disso o combobox para de buscar. */
  onUnavailable?: (error: unknown) => void
}

/** Opção pronta para espalhar no `<li role="option">`. */
type OptionProps = {
  id: string
  role: 'option'
  'aria-selected': boolean
  onMouseDown: (event: MouseEvent) => void
  onMouseMove: () => void
}

/**
 * Lógica de um combobox de sugestões (ARIA combobox + listbox): debounce, descarte de respostas
 * obsoletas, falha silenciosa, teclado (setas, Enter, Escape) e anúncio para leitores de tela.
 * Quem usa só cuida da renderização.
 */
export function useSuggestionCombobox<T extends { id: string }>(options: Options<T>) {
  const listId = useId()
  const [suggestions, setSuggestions] = useState<readonly T[]>([])
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [announcement, setAnnouncement] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requestId = useRef(0)
  const unavailable = useRef(false)
  // As funções de `options` mudam a cada render; a busca agendada usa sempre a mais recente.
  const latest = useRef(options)
  useEffect(() => {
    latest.current = options
  })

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

  function runSearch(query: string) {
    const { search, emptyMessage } = latest.current
    if (!search || unavailable.current) return
    const request = ++requestId.current
    search(query)
      .then((found) => {
        if (request !== requestId.current) return
        setSuggestions(found)
        setActiveIndex(-1)
        setOpen(found.length > 0)
        setAnnouncement(
          found.length === 0
            ? emptyMessage
            : found.length === 1
              ? '1 sugestão disponível. Use as setas para navegar e Enter para escolher.'
              : `${String(found.length)} sugestões disponíveis. Use as setas para navegar e Enter para escolher.`,
        )
      })
      .catch((error: unknown) => {
        if (request !== requestId.current) return
        unavailable.current = true
        close()
        latest.current.onUnavailable?.(error)
      })
  }

  /** Chame a cada mudança do texto do campo. */
  function handleQueryChange(text: string) {
    if (timer.current) clearTimeout(timer.current)
    const query = text.trim()
    if (!latest.current.search || query.length < MIN_CHARS) {
      close()
      return
    }
    timer.current = setTimeout(() => {
      runSearch(query)
    }, DEBOUNCE_MS)
  }

  function choose(item: T) {
    close()
    latest.current.onChoose(item)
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

  return {
    listId,
    suggestions,
    expanded,
    announcement,
    /** Para anúncios próprios da tela (ex.: depois de preencher o formulário). */
    setAnnouncement,
    handleQueryChange,
    close,
    /** Atributos do `<input>`; `onBlur` fecha a lista (some-o se precisar de mais). */
    inputProps: {
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': expanded,
      'aria-controls': expanded ? listId : undefined,
      'aria-activedescendant': expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
      onKeyDown: handleKeyDown,
      onBlur: close,
    } as const,
    getOptionProps(index: number, item: T): OptionProps {
      return {
        id: optionId(index),
        role: 'option',
        'aria-selected': index === activeIndex,
        // mousedown (e não click) mantém o foco no campo e evita o blur que fecharia a lista.
        onMouseDown: (event) => {
          event.preventDefault()
          choose(item)
        },
        onMouseMove: () => {
          setActiveIndex(index)
        },
      }
    },
  }
}
