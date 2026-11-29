import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { PLACE_CATEGORIES, PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import { isPlaceCategory } from '@/features/places/data/place-categories'
import type { PlaceFilters, VisitFilter } from '@/features/places/data/group-places'
import { cn } from '@/lib/utils'

const VISIT_OPTIONS: readonly { value: VisitFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'to-visit', label: 'A visitar' },
  { value: 'visited', label: 'Visitados' },
]

type PlaceFiltersBarProps = {
  filters: PlaceFilters
  onChange: (filters: PlaceFilters) => void
}

/** Filtros numa linha: visitado ou não (botões alternáveis) e categoria (select nativo). */
export function PlaceFiltersBar({ filters, onChange }: PlaceFiltersBarProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div role="group" aria-label="Mostrar lugares" className="flex flex-wrap gap-2">
        {VISIT_OPTIONS.map((option) => {
          const active = filters.visit === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                onChange({ ...filters, visit: option.value })
              }}
              className={cn(
                'inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-transparent text-foreground hover:bg-accent',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
      <div className="flex items-center gap-3">
        <Label htmlFor="lugares-categoria" className="shrink-0 text-muted-foreground">
          Categoria
        </Label>
        <NativeSelect
          id="lugares-categoria"
          className="sm:w-52"
          value={filters.category}
          onChange={(event) => {
            const value = event.target.value
            onChange({ ...filters, category: isPlaceCategory(value) ? value : 'all' })
          }}
        >
          <option value="all">Todas</option>
          {PLACE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {PLACE_CATEGORY_LABELS[category]}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}
