import { useEffect, useState } from 'react'

import { FormAlert } from '@/components/form-alert'

import type { AuthActionResult } from './auth-context'
import { googleSignInEnabled } from './google-enabled'

type GoogleSignInProps = {
  /** "Entrar com o Google" ou "Continuar com o Google". */
  label: string
  onSignIn: () => Promise<AuthActionResult>
  /** Erro da volta do Google, já traduzido (`useAuth().callbackError`). */
  callbackError: string | null
}

/** Logo "G" oficial do Google, nas cores da marca (não muda com o tema). */
function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5 shrink-0">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

/**
 * Botão "Entrar com o Google" no padrão visual do Google (fundo branco ou #131314 no escuro,
 * borda cinza, logo oficial) e o separador "ou" antes do formulário de e-mail. As cores fixas
 * são exigência da marca do Google, exceção às cores por token. Desligado
 * (`googleSignInEnabled`), só mostra o erro da volta, se houver.
 */
export function GoogleSignIn({ label, onSignIn, callbackError }: GoogleSignInProps) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Voltar do Google pelo botão do navegador pode restaurar a página da memória (bfcache):
  // libera o botão de novo.
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) setPending(false)
    }
    window.addEventListener('pageshow', handlePageShow)
    return () => {
      window.removeEventListener('pageshow', handlePageShow)
    }
  }, [])

  async function handleClick() {
    setError(null)
    setPending(true)
    const result = await onSignIn()
    // Com sucesso a página vai para o Google: o botão fica desativado até sair.
    if (!result.ok) {
      setError(result.message)
      setPending(false)
    }
  }

  const message = error ?? callbackError

  if (!googleSignInEnabled()) return message ? <FormAlert>{message}</FormAlert> : null

  return (
    <div className="flex flex-col gap-5">
      {message ? <FormAlert>{message}</FormAlert> : null}
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={pending}
        className="inline-flex h-12 w-full items-center justify-center gap-3 rounded-full border border-[#747775] bg-white px-6 text-base font-medium text-[#1f1f1f] transition-colors duration-150 hover:bg-[#f2f2f2] active:bg-[#e8e8e8] disabled:pointer-events-none disabled:opacity-60 dark:border-[#8e918f] dark:bg-[#131314] dark:text-[#e3e3e3] dark:hover:bg-[#2a2a2c] dark:active:bg-[#333336]"
      >
        <GoogleLogo />
        {pending ? 'Abrindo o Google…' : label}
      </button>
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
        ou com e-mail
        <span aria-hidden="true" className="h-px flex-1 bg-border" />
      </div>
    </div>
  )
}
