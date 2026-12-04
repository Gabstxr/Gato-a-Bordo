/** Login com o Google: só aparece com `VITE_GOOGLE_SIGN_IN=true`, depois de ligado no Supabase. */
export function googleSignInEnabled(): boolean {
  return import.meta.env.VITE_GOOGLE_SIGN_IN?.trim() === 'true'
}
