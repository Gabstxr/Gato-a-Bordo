/**
 * Falha ao baixar o código de uma página (rota `lazy`). Acontece sobretudo depois de um deploy:
 * a aba aberta pede um arquivo antigo que já não existe. Mensagens dos navegadores:
 * Chrome/Edge "Failed to fetch dynamically imported module", Safari "Importing a module script
 * failed", Firefox "error loading dynamically imported module".
 */
export function isChunkLoadError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /dynamically imported module|importing a module script failed/i.test(error.message)
  )
}

const RELOAD_KEY = 'tripbook:chunk-reload-at'
/** Uma recarga automática por janela: se a falha voltar logo depois, mostra a tela de erro. */
const RELOAD_WINDOW_MS = 10_000

/**
 * Recarrega a página uma vez quando o Vite não consegue baixar um chunk (evento
 * `vite:preloadError`), para pegar a versão nova do app. A guarda em `sessionStorage` evita
 * laço de recargas; fora dela, o erro segue para o `errorElement` da raiz.
 */
export function reloadOnceOnChunkError(): void {
  window.addEventListener('vite:preloadError', (event) => {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < RELOAD_WINDOW_MS) return
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
    event.preventDefault()
    window.location.reload()
  })
}
