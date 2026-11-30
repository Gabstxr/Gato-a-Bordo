import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

type ModalProps = {
  title: string
  /** Linha curta abaixo do título (ex.: tipo do grupo). */
  subtitle?: ReactNode
  children: ReactNode
  /**
   * Destino do foco ao fechar quando quem abriu o modal já saiu da página (ex.: a linha do
   * item apagado). Sem isso, o foco cairia no `body`.
   */
  returnFocusTo?: () => HTMLElement | null
  /** `sm` para formulários de um campo só. */
  size?: 'default' | 'sm'
  onClose: () => void
}

/**
 * Modal centralizado sobre `<dialog>` nativo (`showModal`): foco preso e fundo inerte
 * pelo navegador, Esc e clique fora fecham. Monte-o só enquanto estiver aberto. O foco inicial
 * vai para o elemento com `data-autofocus` (se houver) ou para "Fechar" e, ao fechar, volta a quem abriu (ou a `returnFocusTo`). Para confirmações
 * simples, use `ConfirmDialog`.
 */
export function Modal({
  title,
  subtitle,
  children,
  returnFocusTo,
  size = 'default',
  onClose,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const returnFocusRef = useRef(returnFocusTo)
  // Onde o clique começou: arrastar de dentro (ex.: selecionar texto) e soltar no fundo não fecha.
  const pressedOnBackdrop = useRef(false)
  const titleId = useId()

  useEffect(() => {
    returnFocusRef.current = returnFocusTo
  }, [returnFocusTo])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const active = document.activeElement
    const opener = active instanceof HTMLElement && active !== document.body ? active : null
    if (!dialog.open) dialog.showModal()
    // Um campo marcado com `data-autofocus` recebe o foco; sem ele, "Fechar".
    const preferred = dialog.querySelector('[data-autofocus]')
    if (preferred instanceof HTMLElement) preferred.focus()
    else closeRef.current?.focus()
    return () => {
      if (dialog.open) dialog.close()
      const target = opener?.isConnected ? opener : (returnFocusRef.current?.() ?? null)
      target?.focus()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Esc: quem decide é o pai (estado).
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        // Clique no fundo (fora da caixa): o alvo é o próprio <dialog>, do início ao fim.
        const fromBackdrop = pressedOnBackdrop.current
        pressedOnBackdrop.current = false
        if (fromBackdrop && event.target === event.currentTarget) onClose()
      }}
      className={cn(
        'm-auto max-h-[calc(100dvh-2.5rem)] w-[calc(100%-2.5rem)] rounded-lg border border-border bg-card p-0 text-card-foreground shadow-lg outline-none backdrop:bg-scrim/60',
        size === 'sm' ? 'max-w-sm' : 'max-w-lg',
      )}
    >
      <div className="flex max-h-[calc(100dvh-2.5rem)] flex-col">
        <header className="flex items-start gap-3 border-b border-border px-6 py-5">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-2xl leading-tight font-normal break-words">
              {title}
            </h2>
            {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="-mt-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </dialog>
  )
}
