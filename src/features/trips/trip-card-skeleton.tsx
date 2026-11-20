import { Skeleton } from '@/components/ui/skeleton'

export function TripCardSkeleton() {
  return (
    <div aria-hidden="true">
      <Skeleton className="aspect-[4/3] w-full rounded-lg" />
      <Skeleton className="mt-4 h-3 w-32" />
      <Skeleton className="mt-3 h-7 w-3/5" />
      <Skeleton className="mt-2 h-4 w-2/5" />
    </div>
  )
}
