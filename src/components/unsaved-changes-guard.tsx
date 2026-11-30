import { useContext, useEffect } from 'react'
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { skipsUnsavedGuard } from '@/lib/skip-unsaved-guard'

type UnsavedChangesGuardProps = {
  /** Há alterações não salvas. */
  when: boolean
  /**
   * Envio em andamento: a troca de rota passa (é a navegação de sucesso), mas fechar a aba
   * continua pedindo confirmação, para não cortar um envio no meio.
   */
  submitting?: boolean
}

/**
 * Pergunta antes de sair de um formulário com alterações não salvas: troca de rota pelo app
 * (links, menu, voltar do navegador) abre um `ConfirmDialog`; fechar ou recarregar a aba usa o
 * aviso do próprio navegador (`beforeunload`). Mudanças só de `?busca` ou `#âncora` passam, e
 * também navegações com `state: SKIP_UNSAVED_GUARD`.
 *
 * O bloqueio de rota exige um data router (`createBrowserRouter`); fora dele (testes com
 * `MemoryRouter`) só o `beforeunload` vale.
 */
export function UnsavedChangesGuard({ when, submitting = false }: UnsavedChangesGuardProps) {
  const dataRouter = useContext(UNSAFE_DataRouterContext)
  const blockUnload = when || submitting

  useEffect(() => {
    if (!blockUnload) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [blockUnload])

  return dataRouter ? <RouteBlocker when={when && !submitting} /> : null
}

function RouteBlocker({ when }: { when: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when &&
      currentLocation.pathname !== nextLocation.pathname &&
      !skipsUnsavedGuard(nextLocation.state),
  )

  if (blocker.state !== 'blocked') return null

  return (
    <ConfirmDialog
      title="Sair sem salvar?"
      description="O que você mudou neste formulário vai se perder."
      confirmLabel="Sair sem salvar"
      cancelLabel="Continuar editando"
      destructive
      onConfirm={() => {
        blocker.proceed()
      }}
      onClose={() => {
        blocker.reset()
      }}
    />
  )
}
