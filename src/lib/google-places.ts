import { importLibrary, setOptions } from '@googlemaps/js-api-loader'

import { reportError } from '@/lib/report-error'

/** Sugestão de destino: `label` é o texto que vai para o campo. */
export interface PlaceSuggestion {
  id: string
  label: string
}

/** Interface mínima do serviço de sugestões (fácil de trocar por um mock nos testes). */
export interface PlacesService {
  /** Sugestões de cidades para o texto. Rejeita se a API não puder ser carregada ou falhar. */
  suggest(input: string): Promise<PlaceSuggestion[]>
  /** Encerra a sessão de cobrança (ao escolher uma sugestão): a próxima busca abre outra. */
  endSession(): void
}

const COUNTRY_SUFFIX = /^(brasil|brazil)$/i

/**
 * Texto da previsão do Google ("Salvador, BA, Brasil" ou "Lisboa, Portugal") no formato do app:
 * "Cidade, Estado" no Brasil e "Cidade, Estado, País" fora dele. Remove o país "Brasil" e
 * partes repetidas.
 */
export function formatPlaceLabel(text: string): string {
  const parts = text
    .split(/,| - /)
    .map((part) => part.trim())
    .filter((part) => part !== '')
  const last = parts.at(-1)
  if (parts.length > 1 && last !== undefined && COUNTRY_SUFFIX.test(last)) parts.pop()
  return parts.filter((part, index) => part !== parts[index - 1]).join(', ')
}

/** Tipos de lugar aceitos: cidades, municípios, estados e países (no máximo 5 pela API). */
const PRIMARY_TYPES = [
  'locality',
  'administrative_area_level_3',
  'administrative_area_level_2',
  'administrative_area_level_1',
  'country',
]

let placesLibrary: Promise<google.maps.PlacesLibrary> | null = null

function loadPlaces(apiKey: string): Promise<google.maps.PlacesLibrary> {
  if (!placesLibrary) {
    setOptions({ key: apiKey, v: 'weekly', language: 'pt-BR', region: 'BR' })
    placesLibrary = importLibrary('places')
    // Se o carregamento falhar (rede, chave inválida, bloqueador), a promessa rejeitada fica
    // guardada: o loader não aceita `setOptions` de novo, então não há nova tentativa nesta
    // sessão e o campo de destino segue como texto livre.
  }
  return placesLibrary
}

function createGooglePlacesService(apiKey: string): PlacesService {
  let token: google.maps.places.AutocompleteSessionToken | null = null

  return {
    async suggest(input) {
      const places = await loadPlaces(apiKey)
      token ??= new places.AutocompleteSessionToken()
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input,
        language: 'pt-BR',
        // Preferência (não restrição) pelo Brasil: destinos no exterior continuam aparecendo.
        region: 'br',
        includedPrimaryTypes: PRIMARY_TYPES,
        sessionToken: token,
      })
      const result: PlaceSuggestion[] = []
      for (const suggestion of suggestions) {
        const prediction = suggestion.placePrediction
        if (!prediction) continue
        const label = formatPlaceLabel(prediction.text.text)
        if (label) result.push({ id: prediction.placeId, label })
      }
      return result
    },
    endSession() {
      token = null
    },
  }
}

let cached: { key: string; service: PlacesService } | null = null

/**
 * Serviço de sugestões do Google Places, ou `null` quando não há chave
 * (`VITE_GOOGLE_MAPS_API_KEY`): o campo de destino vira texto livre. A API só é carregada na
 * primeira busca. A chave nunca é registrada em log.
 */
export function getPlacesService(): PlacesService | null {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return null
  if (cached?.key !== key) cached = { key, service: createGooglePlacesService(key) }
  return cached.service
}

/** Registra falha de sugestões sem dados do usuário (nem o texto digitado). */
export function reportPlacesError(error: unknown): void {
  reportError(error, 'places:suggest')
}
