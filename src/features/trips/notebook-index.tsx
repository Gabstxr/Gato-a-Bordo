import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'

import { EXAMPLE_TRIP_ID } from './example-trip'
import { notebookNumber, TRIP_NOTEBOOKS } from './trip-modules'

/** Índice editorial dos quatro cadernos, com links para a pré-visualização de exemplo. */
export function NotebookIndex() {
  return (
    <ol className="divide-y divide-border border-b border-border">
      {TRIP_NOTEBOOKS.map((module) => {
        const Icon = module.icon
        return (
          <li key={module.slug}>
            <Link
              to={`/viagens/${EXAMPLE_TRIP_ID}/${module.path}`}
              className="group grid grid-cols-[2.25rem_1fr_auto] items-start gap-x-4 rounded-sm py-5 sm:grid-cols-[3.5rem_1fr_auto] sm:py-6"
            >
              <span
                aria-hidden="true"
                className="font-serif text-2xl leading-none font-normal text-terracotta sm:text-[2rem]"
              >
                {notebookNumber(module.slug)}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-serif text-xl leading-tight sm:text-2xl">
                  {module.label}
                  <Icon
                    aria-hidden="true"
                    className="size-4 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                  {module.description}
                </span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="mt-1 size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-ink"
                strokeWidth={1.5}
              />
            </Link>
          </li>
        )
      })}
    </ol>
  )
}
