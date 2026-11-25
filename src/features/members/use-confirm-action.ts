import { useConfirmAction as useSharedConfirmAction } from '@/hooks/use-confirm-action'

import { failureMessage } from './action-messages'
import type { ActionResult } from './members-api'

type Failure = Extract<ActionResult, { ok: false }>

function describe(failure: Failure): string {
  return failureMessage(failure.reason, failure.code)
}

/** Confirmação de escrita de Pessoas: o hook compartilhado com as mensagens de `action-messages`. */
export function useConfirmAction<T>(run: (target: T) => Promise<ActionResult>) {
  return useSharedConfirmAction<T, Failure>(run, describe)
}
