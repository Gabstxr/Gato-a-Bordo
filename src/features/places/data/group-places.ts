import type { PlaceCategory } from '@/lib/google-places'

import type { PlaceView } from './place-mapper'

export const OTHER_PLACES_LABEL = 'Outros lugares'

export type VisitFilter = 'to-visit' | 'visited' | 'all'

export interface PlaceFilters {
  category: PlaceCategory | 'all'
  visit: VisitFilter
}

export interface PlaceGroup {
  /** Nome da área; `null` = "Outros lugares" (sem área). */
  area: string | null
  label: string
  places: PlaceView[]
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
}

/** Aplica os filtros de categoria e de visita. */
export function filterPlaces(places: readonly PlaceView[], filters: PlaceFilters): PlaceView[] {
  return places.filter((place) => {
    if (filters.category !== 'all' && place.category !== filters.category) return false
    if (filters.visit === 'to-visit') return place.visitedAt === null
    if (filters.visit === 'visited') return place.visitedAt !== null
    return true
  })
}

/**
 * Agrupa por área (grupos e itens em ordem alfabética, pt-BR). Lugares sem área ficam no fim,
 * em "Outros lugares". Áreas que diferem só por maiúsculas ou acentos viram um grupo só.
 */
export function groupPlacesByArea(places: readonly PlaceView[]): PlaceGroup[] {
  const byArea = new Map<string, PlaceGroup>()
  const others: PlaceView[] = []
  for (const place of places) {
    const area = place.area?.trim() ?? ''
    if (area === '') {
      others.push(place)
      continue
    }
    const key = area.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '')
    const group = byArea.get(key)
    if (group) group.places.push(place)
    else byArea.set(key, { area, label: area, places: [place] })
  }
  const byName = (a: PlaceView, b: PlaceView) => compareText(a.name, b.name)
  const groups = [...byArea.values()].sort((a, b) => compareText(a.label, b.label))
  for (const group of groups) group.places.sort(byName)
  if (others.length > 0) {
    groups.push({ area: null, label: OTHER_PLACES_LABEL, places: others.sort(byName) })
  }
  return groups
}
