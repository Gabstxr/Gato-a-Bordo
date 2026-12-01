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

// ---------------------------------------------------------------------------
// Estabelecimentos e pontos de interesse (aba "Lugares")
// ---------------------------------------------------------------------------

export type PlaceCategory =
  | 'food'
  | 'attraction'
  | 'museum'
  | 'viewpoint'
  | 'nature'
  | 'shopping'
  | 'nightlife'
  | 'lodging'
  | 'other'

/** Sugestão de lugar: nome e endereço curto. */
export interface PointOfInterestSuggestion {
  id: string
  primaryText: string
  secondaryText: string
}

export interface PointOfInterestDetails {
  googlePlaceId: string
  name: string
  address: string | null
  /** Bairro ou, na falta dele, cidade. */
  area: string | null
  lat: number
  lng: number
  category: PlaceCategory
}

export interface SuggestPointsOptions {
  /** Viés (preferência, não restrição) de localização, ex.: o centro do destino da viagem. */
  locationBias?: { lat: number; lng: number }
  /**
   * Destino da viagem ("Lisboa, Portugal"), usado só como contexto: se o texto buscado não o
   * contiver, a busca vai como "<texto>, <destino>". Vazio é ignorado.
   */
  destination?: string
}

/** Interface mínima da busca de lugares (fácil de trocar por um mock nos testes). */
export interface PointsOfInterestService {
  /** Sugestões de lugares. Rejeita se a API não puder ser carregada ou falhar. */
  suggest(input: string, opts?: SuggestPointsOptions): Promise<PointOfInterestSuggestion[]>
  /** Detalhes do lugar escolhido; encerra a sessão de cobrança. Rejeita se falhar. */
  details(placeId: string): Promise<PointOfInterestDetails>
}

const CATEGORY_BY_TYPE: Readonly<Record<string, PlaceCategory>> = {
  restaurant: 'food',
  cafe: 'food',
  bakery: 'food',
  meal_takeaway: 'food',
  meal_delivery: 'food',
  food: 'food',
  ice_cream_shop: 'food',
  museum: 'museum',
  art_gallery: 'museum',
  tourist_attraction: 'attraction',
  amusement_park: 'attraction',
  aquarium: 'attraction',
  zoo: 'attraction',
  church: 'attraction',
  place_of_worship: 'attraction',
  historical_landmark: 'attraction',
  observation_deck: 'viewpoint',
  park: 'nature',
  beach: 'nature',
  national_park: 'nature',
  natural_feature: 'nature',
  campground: 'nature',
  shopping_mall: 'shopping',
  store: 'shopping',
  supermarket: 'shopping',
  market: 'shopping',
  bar: 'nightlife',
  night_club: 'nightlife',
  lodging: 'lodging',
  hotel: 'lodging',
  hostel: 'lodging',
  resort_hotel: 'lodging',
  bed_and_breakfast: 'lodging',
}

/** Categoria do app a partir dos tipos do Google. Vale o primeiro tipo reconhecido. */
export function mapGoogleTypesToCategory(types: readonly string[]): PlaceCategory {
  for (const type of types) {
    const category = CATEGORY_BY_TYPE[type]
    if (category) return category
  }
  return 'other'
}

/** Link do Google Maps para o lugar; sem place id, busca por nome e endereço. */
export function buildGoogleMapsUrl(place: {
  googlePlaceId?: string | null
  name: string
  address?: string | null
}): string {
  const query = [place.name, place.address].filter((part) => part && part.trim() !== '').join(' ')
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  return place.googlePlaceId
    ? `${url}&query_place_id=${encodeURIComponent(place.googlePlaceId)}`
    : url
}

/** Bairro (`sublocality`/`neighborhood`) ou, na falta dele, a cidade (`locality`). */
export function pickArea(
  components: readonly { longText: string | null; types: string[] }[],
): string | null {
  for (const wanted of ['sublocality_level_1', 'sublocality', 'neighborhood', 'locality']) {
    const found = components.find((component) => component.types.includes(wanted))
    if (found?.longText) return found.longText
  }
  return null
}

/**
 * Endereço curto a partir das partes do Google: "Rua, número - Bairro, CEP" (sem cidade, estado,
 * país nem referências como "esquina com…"). Sem rua (parque, praia), usa `fallback`, o endereço
 * completo do Google.
 */
export function shortAddress(
  components: readonly { longText: string | null; types: string[] }[],
  fallback: string | null,
): string | null {
  const part = (...types: string[]) => {
    for (const type of types) {
      const text = components.find((component) => component.types.includes(type))?.longText?.trim()
      if (text) return text
    }
    return null
  }
  const route = part('route')
  if (!route) return fallback
  const number = part('street_number')
  const street = number ? `${route}, ${number}` : route
  const neighborhood = part('sublocality_level_1', 'sublocality', 'neighborhood')
  const withNeighborhood = neighborhood ? `${street} - ${neighborhood}` : street
  const postalCode = part('postal_code')
  return postalCode ? `${withNeighborhood}, ${postalCode}` : withNeighborhood
}

const BIAS_RADIUS_METERS = 50000

/** Teto das previsões guardadas na sessão (as mais antigas saem primeiro). */
const MAX_STORED_PREDICTIONS = 100

/** Minúsculas e sem acentos, para comparar o texto digitado com o destino. */
function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** Acrescenta o destino como contexto quando o texto ainda não o menciona. */
export function withDestinationContext(input: string, destination: string | undefined): string {
  const context = destination?.trim()
  if (!context || normalizeText(input).includes(normalizeText(context))) return input
  return `${input}, ${context}`
}

/** Previsão guardada com o que o autocomplete já entregou (nome e tipos): evita campos pagos. */
interface StoredPrediction {
  prediction: google.maps.places.PlacePrediction
  name: string
  types: string[]
}

function createGooglePointsService(apiKey: string): PointsOfInterestService {
  let token: google.maps.places.AutocompleteSessionToken | null = null
  // Previsões da sessão: `toPlace()` carrega a sessão de cobrança até o `fetchFields`. Acumula
  // entre buscas (respostas fora de ordem não perdem a opção escolhida) e zera no `details`.
  const predictions = new Map<string, StoredPrediction>()

  return {
    async suggest(input, opts) {
      const places = await loadPlaces(apiKey)
      token ??= new places.AutocompleteSessionToken()
      const bias = opts?.locationBias
      const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: withDestinationContext(input, opts?.destination),
        language: 'pt-BR',
        sessionToken: token,
        // Viés, não restrição: lugares fora da região continuam aparecendo.
        ...(bias ? { locationBias: { center: bias, radius: BIAS_RADIUS_METERS } } : {}),
      })
      const result: PointOfInterestSuggestion[] = []
      for (const suggestion of suggestions) {
        const prediction = suggestion.placePrediction
        if (!prediction) continue
        const primaryText = prediction.mainText?.text || prediction.text.text
        if (!primaryText) continue
        predictions.delete(prediction.placeId)
        predictions.set(prediction.placeId, {
          prediction,
          name: primaryText,
          types: prediction.types,
        })
        result.push({
          id: prediction.placeId,
          primaryText,
          secondaryText: prediction.secondaryText?.text ?? '',
        })
      }
      while (predictions.size > MAX_STORED_PREDICTIONS) {
        const oldest = predictions.keys().next()
        if (oldest.done) break
        predictions.delete(oldest.value)
      }
      return result
    },
    async details(placeId) {
      try {
        const stored = predictions.get(placeId)
        // Sem a previsão não dá para continuar a sessão sem pedir campos pagos (nome, tipo):
        // recusa, e a tela mostra o aviso para preencher à mão ou buscar de novo.
        if (!stored) throw new Error('prediction_not_found')
        const place = stored.prediction.toPlace()
        // Só campos básicos: o nome e a categoria já vieram do autocomplete.
        await place.fetchFields({
          fields: ['formattedAddress', 'location', 'addressComponents'],
        })
        const location = place.location
        if (!location) throw new Error('place_without_location')
        return {
          googlePlaceId: placeId,
          name: stored.name,
          address: shortAddress(place.addressComponents ?? [], place.formattedAddress ?? null),
          area: pickArea(place.addressComponents ?? []),
          lat: location.lat(),
          lng: location.lng(),
          category: mapGoogleTypesToCategory(stored.types),
        }
      } finally {
        // Encerra a sessão de cobrança (mesmo em falha): a próxima busca abre outra.
        token = null
        predictions.clear()
      }
    },
  }
}

let cachedPoints: { key: string; service: PointsOfInterestService } | null = null

/**
 * Busca de lugares do Google Places, ou `null` sem `VITE_GOOGLE_MAPS_API_KEY`. Compartilha o
 * carregamento da API com `getPlacesService`. A chave nunca é registrada em log.
 */
export function getPointsOfInterestService(): PointsOfInterestService | null {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return null
  if (cachedPoints?.key !== key) cachedPoints = { key, service: createGooglePointsService(key) }
  return cachedPoints.service
}

/** Registra falha da busca de lugares sem dados do usuário (nem o texto digitado). */
export function reportPointsOfInterestError(error: unknown): void {
  reportError(error, 'places:points-of-interest')
}
