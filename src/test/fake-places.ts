import { vi } from 'vitest'

import type {
  PointOfInterestDetails,
  PointOfInterestSuggestion,
  PointsOfInterestService,
} from '@/lib/google-places'

export const FAKE_POINT_SUGGESTIONS: PointOfInterestSuggestion[] = [
  { id: 'place-1', primaryText: 'Mirante da Sé', secondaryText: 'Rua Augusta, Lisboa' },
  { id: 'place-2', primaryText: 'Museu do Fado', secondaryText: 'Alfama, Lisboa' },
]

export const FAKE_POINT_DETAILS: PointOfInterestDetails = {
  googlePlaceId: 'place-1',
  name: 'Mirante da Sé',
  address: 'Rua Augusta, Lisboa, Portugal',
  area: 'Alfama',
  lat: 38.711,
  lng: -9.133,
  category: 'viewpoint',
}

/** Serviço de lugares falso para testes; `overrides` troca as respostas. */
export function fakePointsOfInterest(
  overrides: { suggestions?: PointOfInterestSuggestion[]; details?: PointOfInterestDetails } = {},
) {
  return {
    suggest: vi.fn<PointsOfInterestService['suggest']>(() =>
      Promise.resolve(overrides.suggestions ?? FAKE_POINT_SUGGESTIONS),
    ),
    details: vi.fn<PointsOfInterestService['details']>(() =>
      Promise.resolve(overrides.details ?? FAKE_POINT_DETAILS),
    ),
  } satisfies PointsOfInterestService
}
