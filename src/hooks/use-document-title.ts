import { useEffect } from 'react'

const APP_NAME = 'Tripbook'

/** Define `document.title` como "<título> · Tripbook" (ou só "Tripbook" sem título). */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
