import { useEffect } from 'react'

const APP_NAME = 'Gato a Bordo'

/** Define `document.title` como "<título> · Gato a Bordo" (ou só "Gato a Bordo" sem título). */
export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])
}
