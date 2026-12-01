import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const loader = vi.hoisted(() => ({ setOptions: vi.fn(), importLibrary: vi.fn() }))

vi.mock('@googlemaps/js-api-loader', () => ({
  setOptions: loader.setOptions,
  importLibrary: loader.importLibrary,
}))

import {
  getPointsOfInterestService,
  pickArea,
  shortAddress,
  withDestinationContext,
} from './google-places'

class FakeToken {}

interface FakePlaceOptions {
  location?: { lat: () => number; lng: () => number } | null
  fetchFails?: boolean
}

function fakePlace({ location, fetchFails = false }: FakePlaceOptions = {}) {
  return {
    fetchFields: vi.fn(() =>
      fetchFails ? Promise.reject(new Error('falhou')) : Promise.resolve(),
    ),
    location: location === undefined ? { lat: () => 38.71, lng: () => -9.14 } : location,
    formattedAddress: 'Praça Luís de Camões, Lisboa',
    addressComponents: [
      { longText: 'Lisboa', types: ['locality'] },
      { longText: 'Chiado', types: ['sublocality_level_1'] },
    ],
  }
}

function fakePrediction(
  id: string,
  {
    name = id,
    types = [],
    place = fakePlace(),
    withMainText = true,
  }: {
    name?: string
    types?: string[]
    place?: ReturnType<typeof fakePlace>
    withMainText?: boolean
  } = {},
) {
  return {
    placeId: id,
    text: { text: `${name}, Lisboa` },
    mainText: withMainText ? { text: name } : null,
    secondaryText: { text: 'Lisboa, Portugal' },
    types,
    toPlace: vi.fn(() => place),
    place,
  }
}

const fetchSuggestions = vi.fn()
const PlaceConstructor = vi.fn()

let keyCounter = 0

/** Um serviço novo por teste (a chave muda, então o cache do módulo não reaproveita o estado). */
function newService() {
  keyCounter += 1
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', `chave-${String(keyCounter)}`)
  const service = getPointsOfInterestService()
  if (!service) throw new Error('serviço indisponível')
  return service
}

function respondWith(...predictions: ReturnType<typeof fakePrediction>[]) {
  fetchSuggestions.mockResolvedValueOnce({
    suggestions: predictions.map((placePrediction) => ({ placePrediction })),
  })
}

function tokenOfCall(index: number): unknown {
  return fetchSuggestions.mock.calls[index]?.[0]?.sessionToken
}

beforeEach(() => {
  fetchSuggestions.mockReset()
  PlaceConstructor.mockReset()
  loader.importLibrary.mockResolvedValue({
    AutocompleteSessionToken: FakeToken,
    AutocompleteSuggestion: { fetchAutocompleteSuggestions: fetchSuggestions },
    Place: PlaceConstructor,
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('serviço de lugares (Google): sessão de cobrança', () => {
  it('reaproveita o token entre buscas e abre outro depois do details', async () => {
    const service = newService()
    respondWith(fakePrediction('a'))
    respondWith(fakePrediction('b'))
    respondWith(fakePrediction('c'))

    await service.suggest('mer')
    await service.suggest('merc')
    expect(tokenOfCall(0)).toBeInstanceOf(FakeToken)
    expect(tokenOfCall(1)).toBe(tokenOfCall(0))

    await service.details('b')
    await service.suggest('outro')
    expect(tokenOfCall(2)).toBeInstanceOf(FakeToken)
    expect(tokenOfCall(2)).not.toBe(tokenOfCall(0))
  })

  it('zera o token mesmo quando o details falha', async () => {
    const service = newService()
    respondWith(fakePrediction('a', { place: fakePlace({ fetchFails: true }) }))
    respondWith(fakePrediction('b'))

    await service.suggest('mer')
    await expect(service.details('a')).rejects.toThrow('falhou')
    await service.suggest('mer')
    expect(tokenOfCall(1)).not.toBe(tokenOfCall(0))
  })

  it('zera o token quando a previsão não existe (e não cria um Place por id)', async () => {
    const service = newService()
    respondWith(fakePrediction('a'))
    respondWith(fakePrediction('b'))

    await service.suggest('mer')
    await expect(service.details('desconhecida')).rejects.toThrow('prediction_not_found')
    expect(PlaceConstructor).not.toHaveBeenCalled()
    await service.suggest('mer')
    expect(tokenOfCall(1)).not.toBe(tokenOfCall(0))
  })
})

describe('serviço de lugares (Google): details', () => {
  it('usa o toPlace() da previsão e pede só campos básicos', async () => {
    const service = newService()
    const prediction = fakePrediction('abc', {
      name: 'Café A Brasileira',
      types: ['point_of_interest', 'cafe'],
    })
    respondWith(prediction)

    const [suggestion] = await service.suggest('café')
    expect(suggestion).toEqual({
      id: 'abc',
      primaryText: 'Café A Brasileira',
      secondaryText: 'Lisboa, Portugal',
    })
    const details = await service.details('abc')

    expect(prediction.toPlace).toHaveBeenCalledTimes(1)
    expect(prediction.place.fetchFields).toHaveBeenCalledWith({
      fields: ['formattedAddress', 'location', 'addressComponents'],
    })
    expect(details).toEqual({
      googlePlaceId: 'abc',
      name: 'Café A Brasileira',
      address: 'Praça Luís de Camões, Lisboa',
      area: 'Chiado',
      lat: 38.71,
      lng: -9.14,
      category: 'food',
    })
  })

  it('o nome nunca fica vazio: sem mainText usa o texto completo', async () => {
    const service = newService()
    const prediction = fakePrediction('abc', { withMainText: false })
    respondWith(prediction)
    await service.suggest('abc')
    const details = await service.details('abc')
    expect(details.name).toBe('abc, Lisboa')
  })

  it('lugar sem localização: rejeita com place_without_location', async () => {
    const service = newService()
    respondWith(fakePrediction('abc', { place: fakePlace({ location: null }) }))
    await service.suggest('abc')
    await expect(service.details('abc')).rejects.toThrow('place_without_location')
  })

  it('previsões de respostas fora de ordem continuam disponíveis para o details', async () => {
    const service = newService()
    const first = fakePrediction('da-primeira')
    const second = fakePrediction('da-segunda')
    let resolveFirst: (value: unknown) => void = () => {}
    let resolveSecond: (value: unknown) => void = () => {}
    fetchSuggestions
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockReturnValueOnce(new Promise((resolve) => (resolveSecond = resolve)))

    const slow = service.suggest('mer')
    const fast = service.suggest('merc')
    await vi.waitFor(() => {
      expect(fetchSuggestions).toHaveBeenCalledTimes(2)
    })
    // A resposta mais nova chega antes da mais antiga.
    resolveSecond({ suggestions: [{ placePrediction: second }] })
    await fast
    resolveFirst({ suggestions: [{ placePrediction: first }] })
    await slow

    const details = await service.details('da-primeira')
    expect(details.googlePlaceId).toBe('da-primeira')
    expect(first.toPlace).toHaveBeenCalledTimes(1)
  })

  it('guarda no máximo 100 previsões, descartando as mais antigas', async () => {
    const service = newService()
    const many = Array.from({ length: 101 }, (_, index) => fakePrediction(`p${String(index)}`))
    respondWith(...many)
    await service.suggest('muitos')
    await expect(service.details('p0')).rejects.toThrow('prediction_not_found')
  })
})

describe('serviço de lugares (Google): destino como contexto', () => {
  it('busca por "<texto>, <destino>" e não envia region', async () => {
    const service = newService()
    respondWith()
    await service.suggest('Mercado', { destination: 'Lisboa, Portugal' })
    const request = fetchSuggestions.mock.calls[0]?.[0]
    expect(request.input).toBe('Mercado, Lisboa, Portugal')
    expect(request).not.toHaveProperty('region')
  })

  it('não repete o destino quando o texto já o contém (sem diferenciar acento ou caixa)', async () => {
    const service = newService()
    respondWith()
    await service.suggest('mercado LISBOA, portugal', { destination: 'Lisboa, Portugal' })
    expect(fetchSuggestions.mock.calls[0]?.[0].input).toBe('mercado LISBOA, portugal')
  })

  it('ignora destino vazio ou só com espaços', async () => {
    const service = newService()
    respondWith()
    respondWith()
    await service.suggest('Mercado', { destination: '' })
    await service.suggest('Mercado', { destination: '   ' })
    expect(fetchSuggestions.mock.calls[0]?.[0].input).toBe('Mercado')
    expect(fetchSuggestions.mock.calls[1]?.[0].input).toBe('Mercado')
  })
})

describe('withDestinationContext', () => {
  it('compara sem acento e sem diferenciar caixa', () => {
    expect(withDestinationContext('sao paulo bar', 'São Paulo')).toBe('sao paulo bar')
    expect(withDestinationContext('bar', 'São Paulo')).toBe('bar, São Paulo')
    expect(withDestinationContext('bar', undefined)).toBe('bar')
  })
})

describe('pickArea', () => {
  it('prefere o bairro à cidade', () => {
    expect(
      pickArea([
        { longText: 'Lisboa', types: ['locality'] },
        { longText: 'Alfama', types: ['sublocality_level_1'] },
      ]),
    ).toBe('Alfama')
    expect(pickArea([{ longText: 'Belém', types: ['neighborhood'] }])).toBe('Belém')
  })

  it('sem bairro, usa a cidade', () => {
    expect(pickArea([{ longText: 'Sintra', types: ['locality', 'political'] }])).toBe('Sintra')
  })

  it('sem bairro nem cidade (ou com texto vazio), devolve null', () => {
    expect(pickArea([{ longText: 'Portugal', types: ['country'] }])).toBeNull()
    expect(pickArea([{ longText: null, types: ['locality'] }])).toBeNull()
    expect(pickArea([])).toBeNull()
  })
})

describe('shortAddress', () => {
  const TIANGUA = [
    { longText: '901', types: ['street_number'] },
    { longText: 'Rua 12 de Agosto', types: ['route'] },
    { longText: 'Planalto', types: ['sublocality_level_1', 'sublocality', 'political'] },
    { longText: 'Tianguá', types: ['administrative_area_level_2', 'political'] },
    { longText: 'Ceará', types: ['administrative_area_level_1', 'political'] },
    { longText: 'Brasil', types: ['country', 'political'] },
    { longText: '62320-000', types: ['postal_code'] },
  ]
  const FULL =
    'Rua 12 de agosto, 901 (esquina com Ataíde Vasconcelos de Aguiar Planalto - Lions Club, Tianguá - CE, 62320-000'

  it('só rua, número, bairro e CEP', () => {
    expect(shortAddress(TIANGUA, FULL)).toBe('Rua 12 de Agosto, 901 - Planalto, 62320-000')
  })

  it('pula o que faltar', () => {
    const only = (...types: string[]) =>
      TIANGUA.filter((component) => types.some((type) => component.types.includes(type)))
    expect(shortAddress(only('route'), FULL)).toBe('Rua 12 de Agosto')
    expect(shortAddress(only('route', 'postal_code'), FULL)).toBe('Rua 12 de Agosto, 62320-000')
    expect(shortAddress(only('route', 'street_number', 'sublocality'), FULL)).toBe(
      'Rua 12 de Agosto, 901 - Planalto',
    )
  })

  it('sem rua (parque, praia), fica o endereço completo', () => {
    expect(shortAddress([{ longText: 'Planalto', types: ['neighborhood'] }], FULL)).toBe(FULL)
    expect(shortAddress([], null)).toBeNull()
  })
})
