import { MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'

import { FormAlert } from '@/components/form-alert'
import { SuggestionListbox } from '@/components/suggestion-listbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useSuggestionCombobox } from '@/hooks/use-suggestion-combobox'
import {
  reportPointsOfInterestError,
  type PointOfInterestDetails,
  type PointOfInterestSuggestion,
  type PointsOfInterestService,
} from '@/lib/google-places'
import { cn } from '@/lib/utils'

const MAX_LENGTH = 120

type PlaceSearchProps = {
  id: string
  service: PointsOfInterestService
  /** Destino da viagem, usado como contexto da busca (ex.: "Lisboa, Portugal"). */
  destination?: string | undefined
  /** Chamado com os detalhes do lugar escolhido. */
  onPick: (details: PointOfInterestDetails) => void
}

/**
 * "Buscar no Google": combobox (ARIA combobox + listbox) com sugestões de lugares. Ao escolher,
 * busca os detalhes e os entrega a `onPick`. Se a busca ou os detalhes falharem, mostra um aviso
 * e o formulário segue com o preenchimento manual.
 */
export function PlaceSearch({ id, service, destination, onPick }: PlaceSearchProps) {
  const hintId = `${id}-dica`
  const [text, setText] = useState('')
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [warning, setWarning] = useState<string | null>(null)
  const detailsRequestId = useRef(0)

  useEffect(
    () => () => {
      detailsRequestId.current += 1
    },
    [],
  )

  const combobox = useSuggestionCombobox<PointOfInterestSuggestion>({
    // Sem `locationBias`: a viagem ainda não tem coordenadas. Quando tiver, passe o centro aqui.
    search: (query) =>
      destination ? service.suggest(query, { destination }) : service.suggest(query),
    emptyMessage: 'Nenhuma sugestão. Você pode preencher os campos manualmente.',
    onUnavailable: (error) => {
      reportPointsOfInterestError(error)
      setWarning('A busca no Google não está disponível agora. Preencha os campos manualmente.')
    },
    onChoose: choose,
  })

  function choose(suggestion: PointOfInterestSuggestion) {
    setText('')
    setWarning(null)
    setLoadingDetails(true)
    // Contador próprio: digitar de novo (que invalida as sugestões) não descarta os detalhes.
    const request = ++detailsRequestId.current
    service
      .details(suggestion.id)
      .then((details) => {
        if (request !== detailsRequestId.current) return
        setLoadingDetails(false)
        onPick(details)
        combobox.setAnnouncement(`Lugar preenchido: ${details.name}. Confira os campos abaixo.`)
      })
      .catch((error: unknown) => {
        if (request !== detailsRequestId.current) return
        setLoadingDetails(false)
        reportPointsOfInterestError(error)
        setWarning('Não foi possível buscar os dados desse lugar. Preencha os campos manualmente.')
      })
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setText(event.target.value)
    combobox.handleQueryChange(event.target.value)
  }

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Buscar no Google</Label>
      <div className="relative">
        <Input
          id={id}
          value={text}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder="Ex.: Mercado da Ribeira"
          {...combobox.inputProps}
          aria-describedby={hintId}
          onChange={handleChange}
        />
        {combobox.expanded ? (
          <SuggestionListbox id={combobox.listId} label="Sugestões de lugares">
            {combobox.suggestions.map((suggestion, index) => {
              const option = combobox.getOptionProps(index, suggestion)
              return (
                <li
                  key={suggestion.id}
                  {...option}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 py-1.5',
                    option['aria-selected'] && 'bg-accent text-accent-foreground',
                  )}
                >
                  <MapPin
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-[0.9375rem]">
                      {suggestion.primaryText}
                    </span>
                    {suggestion.secondaryText ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {suggestion.secondaryText}
                      </span>
                    ) : null}
                  </span>
                </li>
              )
            })}
          </SuggestionListbox>
        ) : null}
      </div>
      <p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
        Escolha uma sugestão para preencher nome, endereço e categoria. Você pode ajustar depois.
      </p>
      {loadingDetails ? (
        <p className="text-sm text-muted-foreground">Buscando os dados do lugar…</p>
      ) : null}
      {warning ? <FormAlert tone="warning">{warning}</FormAlert> : null}
      <p role="status" className="sr-only">
        {combobox.announcement}
      </p>
    </div>
  )
}
