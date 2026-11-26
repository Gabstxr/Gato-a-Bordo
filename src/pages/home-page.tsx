import { useState } from 'react'

import { PageContainer } from '@/components/layout/page-container'
import { Skeleton } from '@/components/ui/skeleton'
import { ThemeToggle } from '@/features/theme/theme-toggle'
import { useAuth } from '@/features/auth/use-auth'
import { HomeDashboard } from '@/features/home/home-dashboard'
import { HomeWelcome } from '@/features/home/home-welcome'
import { useDocumentTitle } from '@/hooks/use-document-title'

export function HomePage() {
  useDocumentTitle('Início')
  // Hora local fixada na montagem: a saudação não oscila entre re-renders.
  const [now] = useState(() => new Date())
  const { status } = useAuth()

  return (
    <PageContainer className="pb-16 lg:pb-24">
      <div className="flex justify-end pt-3">
        <ThemeToggle />
      </div>
      {status === 'loading' ? (
        <div aria-busy="true" className="pt-8 sm:pt-12 lg:pt-16">
          <span className="sr-only">Abrindo seu caderno…</span>
          <Skeleton className="h-3 w-40" />
          <Skeleton className="mt-4 h-16 w-3/4" />
          <Skeleton className="mt-6 h-6 w-1/2" />
        </div>
      ) : status === 'signed-in' ? (
        <HomeDashboard now={now} />
      ) : (
        <HomeWelcome backendConfigured={status === 'signed-out'} />
      )}
    </PageContainer>
  )
}
