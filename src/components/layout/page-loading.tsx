import { PageContainer } from '@/components/layout/page-container'
import { Skeleton } from '@/components/ui/skeleton'

/** Esqueleto de página inteira, enquanto o código da rota ainda está sendo baixado. */
export function PageLoading() {
  return (
    <PageContainer className="pt-12" aria-busy="true">
      <span className="sr-only">Carregando…</span>
      <Skeleton className="h-4 w-28" />
      <Skeleton className="mt-4 h-12 w-2/3" />
      <Skeleton className="mt-8 h-48 w-full" />
    </PageContainer>
  )
}
