import { Skeleton } from '@/components/ui/skeleton'

/** Esqueleto do bilhete: capa em cima, corpo e canhoto embaixo. */
export function TripCardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-2xl border border-border bg-card">
      <Skeleton className="aspect-[4/3] w-full rounded-none" />
      <div className="flex items-center gap-4 p-4 sm:p-5">
        <div className="flex-1">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="mt-3 h-7 w-3/5" />
          <Skeleton className="mt-2 h-4 w-2/5" />
        </div>
        <Skeleton className="h-14 w-12" />
      </div>
    </div>
  )
}
