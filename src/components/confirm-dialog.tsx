import { useEffect, useId, useRef, type ReactNode } from 'react'

import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'

type ConfirmDialogProps = {
  title: string
  description: ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** Ação destrutiva: o botão de confirmar usa a cor de alerta. */
  destructive?: boolean
  /** Envio em andamento: ignora cliques e Esc, mas mantém o foco dentro do diálogo. */
  pending?: boolean
  /** Falha da última tentativa (o diálogo continua aberto). */
  error?: string | null
  /**
   * Destino do foco ao fechar quando quem abriu o diálogo já saiu da página (ex.: o botão
   * estava numa linha removida). Sem isso, o foco cairia no `body`.
   */
  returnFocusTo?: () => HTMLElement | null
  onConfirm: () => void
  onClose: () => void
}

/**
 * Diálogo de confirmação sobre `<dialog>` nativo (`showModal`): foco preso e fundo inerte
 * pelo navegador, Esc fecha, rotulado por título e descrição. Monte-o só enquanto estiver
 * aberto. O foco inicial vai para "Cancelar" (o caminho seguro) e, ao fechar, volta ao elemento
 * que abriu o diálogo (ou a `returnFocusTo` se ele não existir mais).
 *
 * Durante `pending` os botões usam `aria-disabled` em vez de `disabled`: assim o foco não se
 * perde quando o botão focado é "desligado".
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive = false,
  pending = false,
  error = null,
  returnFocusTo,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const returnFocusRef = useRef(returnFocusTo)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    returnFocusRef.current = returnFocusTo
  }, [returnFocusTo])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (!dialog.open) dialog.showModal()
    cancelRef.current?.focus()
    return () => {
      if (dialog.open) dialog.close()
      const target = opener?.isConnected ? opener : (returnFocusRef.current?.() ?? null)
      target?.focus()
    }
  }, [])

  // Garantia extra: se o foco sair do diálogo durante o envio, ele volta para o diálogo.
  useEffect(() => {
    const dialog = dialogRef.current
    if (pending && dialog && !dialog.contains(document.activeElement)) dialog.focus()
  }, [pending])

  return (
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        // Esc: o navegador fecharia o diálogo sozinho; quem decide é o pai (estado).
        event.preventDefault()
        if (!pending) onClose()
      }}
      className="m-auto w-[calc(100%-2.5rem)] max-w-md rounded-lg border border-border bg-card p-6 text-card-foreground shadow-lg outline-none backdrop:bg-foreground/40 sm:p-8"
    >
      <h2 id={titleId} className="text-2xl leading-tight font-normal">
        {title}
      </h2>
      <div
        id={descriptionId}
        className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground"
      >
        {description}
      </div>
      {error ? <FormAlert className="mt-5">{error}</FormAlert> : null}
      <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button
          ref={cancelRef}
          type="button"
          variant="outline"
          aria-disabled={pending}
          className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
          onClick={() => {
            if (!pending) onClose()
          }}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          aria-disabled={pending}
          onClick={() => {
            if (!pending) onConfirm()
          }}
          className={
            destructive
              ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90 aria-disabled:pointer-events-none aria-disabled:opacity-50'
              : 'aria-disabled:pointer-events-none aria-disabled:opacity-50'
          }
        >
          {pending ? 'Aguarde…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
