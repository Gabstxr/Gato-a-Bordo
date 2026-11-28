/**
 * Aviso que acompanha a volta do formulário para a lista (via `location.state`), por exemplo
 * "algumas fotos não subiram".
 */
export interface JournalWarningState {
  journalWarning: string
}

export function journalWarningState(message: string): JournalWarningState {
  return { journalWarning: message }
}

export function readJournalWarning(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('journalWarning' in state)) return null
  const { journalWarning } = state
  return typeof journalWarning === 'string' && journalWarning !== '' ? journalWarning : null
}

/** Texto do aviso quando algumas fotos não subiram; a entrada foi salva com as demais. */
export function failedPhotosWarning(failed: readonly string[], allFailed: boolean): string {
  const list = failed.join(', ')
  if (failed.length === 1) {
    return `A memória foi salva, mas a foto ${list} não subiu. Edite a memória para tentar de novo.`
  }
  return allFailed
    ? `A memória foi salva, mas nenhuma das fotos subiu (${list}). Edite a memória para tentar de novo.`
    : `A memória foi salva, mas ${String(failed.length)} fotos não subiram (${list}). Edite a memória para tentar de novo.`
}
