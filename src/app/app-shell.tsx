import { useRef } from 'react'
import { Outlet, ScrollRestoration, useNavigation } from 'react-router'

import { useFocusMainOnPageChange } from '@/hooks/use-focus-main-on-page-change'

import { BottomNav } from '@/components/layout/bottom-nav'
import { MobileHeader } from '@/components/layout/mobile-header'
import { Sidebar } from '@/components/layout/sidebar'
import { ThemeProvider } from '@/features/theme/theme-provider'

/** Estrutura global: sidebar (desktop), header + menu inferior (mobile) e conteúdo. */
export function AppShell() {
  const mainRef = useRef<HTMLElement>(null)
  useFocusMainOnPageChange(mainRef)
  // Enquanto o chunk da próxima página (rota lazy) baixa, a página atual continua visível.
  const isNavigating = useNavigation().state === 'loading'

  return (
    <ThemeProvider>
      <div className="min-h-svh">
        <a
          href="#conteudo"
          className="sr-only rounded-full bg-primary px-5 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Pular para o conteúdo
        </a>

        <Sidebar />
        <MobileHeader />

        <main
          ref={mainRef}
          id="conteudo"
          tabIndex={-1}
          aria-busy={isNavigating}
          className="pb-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom))] outline-none lg:pb-0 lg:pl-66"
        >
          <Outlet />
        </main>

        <BottomNav />
        {/* Todo carregamento direto (URL digitada, link externo, recarregar) recebe a chave
          "default" no React Router; sem usar o pathname nesse caso, uma página nova herdaria a
          rolagem de outra página carregada antes na mesma aba. */}
        <ScrollRestoration
          getKey={(location) => (location.key === 'default' ? location.pathname : location.key)}
        />
      </div>
    </ThemeProvider>
  )
}
