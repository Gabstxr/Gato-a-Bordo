import type { ReactNode } from 'react'

type SuggestionListboxProps = {
  id: string
  label: string
  /** As opções (`<li role="option">`). */
  children: ReactNode
}

/** Lista flutuante de sugestões do Google, com a atribuição fora das opções. */
export function SuggestionListbox({ id, label, children }: SuggestionListboxProps) {
  return (
    <div className="absolute inset-x-0 top-full z-20 mt-1 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md">
      <ul id={id} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto">
        {children}
      </ul>
      <p
        className="px-3 pt-1 pb-0.5 text-xs text-muted-foreground"
        // Não selecionável: clicar aqui não pode tirar o foco do campo.
        onMouseDown={(event) => {
          event.preventDefault()
        }}
      >
        Sugestões do Google
      </p>
    </div>
  )
}
