import { PLACE_CATEGORY_LABELS } from '@/features/places/data/place-categories'
import type { PlaceView } from '@/features/places/data/place-mapper'

import type { Loadable } from './loadable'
import { OverviewPanel } from './overview-panel'

type PlacesOverviewProps = {
  state: Loadable<readonly PlaceView[]>
}

const OVERVIEW_PLACE_LIMIT = 5

/** "Lugares a visitar": os primeiros lugares ainda não visitados, com o tipo. */
export function PlacesOverview({ state }: PlacesOverviewProps) {
  return (
    <OverviewPanel
      id="overview-places"
      title="Lugares a visitar"
      state={state}
      loadingLabel="os lugares"
      errorTitle="Não conseguimos carregar os lugares"
      link={{ to: 'lugares', label: 'Ver lugares' }}
    >
      {(places) => {
        const toVisit = places.filter((place) => place.visitedAt === null)
        if (places.length === 0) {
          return <p className="text-sm text-muted-foreground">Nenhum lugar salvo ainda.</p>
        }
        if (toVisit.length === 0) {
          return (
            <p className="text-sm text-muted-foreground">Todos os lugares já foram visitados.</p>
          )
        }
        const more = toVisit.length - OVERVIEW_PLACE_LIMIT
        return (
          <>
            <ul className="divide-y divide-border">
              {toVisit.slice(0, OVERVIEW_PLACE_LIMIT).map((place) => (
                <li
                  key={place.id}
                  className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0"
                >
                  <span className="min-w-0 text-[0.9375rem] break-words">{place.name}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {PLACE_CATEGORY_LABELS[place.category]}
                  </span>
                </li>
              ))}
            </ul>
            {more > 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                +{more} {more === 1 ? 'lugar' : 'lugares'}
              </p>
            ) : null}
          </>
        )
      }}
    </OverviewPanel>
  )
}
