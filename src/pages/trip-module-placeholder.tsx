import { ArrowLeft, Check } from 'lucide-react'
import { Link } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getTripModule, notebookNumber, type TripModuleSlug } from '@/features/trips/trip-modules'
import { useTripOutlet } from '@/features/trips/trip-outlet-context'
import { useDocumentTitle } from '@/hooks/use-document-title'

type TripModulePlaceholderProps = {
  slug: TripModuleSlug
}

/** Aba de um caderno ainda não implementado: descreve o que virá, sem dados inventados. */
export function TripModulePlaceholder({ slug }: TripModulePlaceholderProps) {
  const { trip } = useTripOutlet()
  const tripModule = getTripModule(slug)
  useDocumentTitle(tripModule ? `${tripModule.label} · ${trip.title}` : trip.title)

  if (!tripModule) return null
  const Icon = tripModule.icon

  return (
    <section
      aria-labelledby="module-title"
      className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-16"
    >
      <div>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="font-serif text-sm text-terracotta italic">
            {notebookNumber(slug)}
          </span>
          <p className="eyebrow">Caderno</p>
        </div>
        <h2
          id="module-title"
          className="mt-3 flex items-center gap-3 text-[2.5rem] leading-tight font-light sm:text-5xl"
        >
          {tripModule.label}
          <Icon aria-hidden="true" className="size-6 text-primary" strokeWidth={1.4} />
        </h2>
        <p className="mt-3 max-w-md font-serif text-lg leading-snug text-muted-foreground italic">
          {tripModule.description}
        </p>
        <Badge variant="earth" className="mt-6">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-terracotta" />
          Em preparação
        </Badge>

        <h3 className="mt-10 font-sans text-sm font-medium">O que este caderno vai reunir</h3>
        <ul className="mt-3 border-t border-border">
          {tripModule.upcoming.map((item) => (
            <li
              key={item}
              className="flex items-start gap-3 border-b border-border py-3.5 text-[0.9375rem] leading-relaxed"
            >
              <Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />
              {item}
            </li>
          ))}
        </ul>

        <Button asChild variant="link" size="inline" className="mt-8 min-h-11">
          <Link to=".." preventScrollReset>
            <ArrowLeft aria-hidden="true" />
            Voltar à visão geral
          </Link>
        </Button>
      </div>

      {/* Página pautada em branco: ilustração do caderno ainda vazio. */}
      <figure
        aria-hidden="true"
        className="relative hidden min-h-80 overflow-hidden rounded-lg border border-border bg-card sm:block"
      >
        <div className="absolute inset-y-0 left-10 w-px bg-terracotta/25" />
        <div className="absolute inset-0 top-16 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_1.75rem,var(--border)_1.75rem,var(--border)_calc(1.75rem+1px))]" />
        <figcaption className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-14 text-center font-serif text-xl text-muted-foreground italic">
          Esta página ainda está em branco.
        </figcaption>
      </figure>
    </section>
  )
}
