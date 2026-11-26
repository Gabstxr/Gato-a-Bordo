import { MapPin } from 'lucide-react'
import { useState, type Ref } from 'react'

import { SuggestionListbox } from '@/components/suggestion-listbox'
import { Input } from '@/components/ui/input'
import { useSuggestionCombobox } from '@/hooks/use-suggestion-combobox'
import {
  getPlacesService,
  reportPlacesError,
  type PlaceSuggestion,
  type PlacesService,
} from '@/lib/google-places'
import { cn } from '@/lib/utils'

const MAX_LENGTH = 120

type DestinationFieldProps = {
  id: string
  name?: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  inputRef?: Ref<HTMLInputElement>
  'aria-describedby'?: string | undefined
  'aria-invalid'?: boolean
  /** Serviço de sugestões. Padrão: Google Places (ou `null` sem chave = texto livre). */
  places?: PlacesService | null
}

/**
 * Campo de destino com sugestões de cidades (padrão ARIA combobox + listbox). Sem serviço de
 * sugestões, ou se ele falhar, funciona como um campo de texto livre, sem mensagem de erro.
 */
export function DestinationField({
  id,
  name,
  value,
  onChange,
  onBlur,
  inputRef,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  places: placesProp,
}: DestinationFieldProps) {
  // `undefined` = padrão; `null` = sem sugestões. Resolvido uma vez por montagem.
  const [places] = useState<PlacesService | null>(() =>
    placesProp === undefined ? getPlacesService() : placesProp,
  )
  const combobox = useSuggestionCombobox<PlaceSuggestion>({
    search: places ? (query) => places.suggest(query) : null,
    emptyMessage: 'Nenhuma sugestão. Você pode digitar o destino livremente.',
    // Falha silenciosa: o campo segue como texto livre e não tentamos de novo nesta tela.
    onUnavailable: reportPlacesError,
    onChoose: (suggestion) => {
      onChange(suggestion.label.slice(0, MAX_LENGTH))
      places?.endSession()
    },
  })

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        ref={inputRef}
        value={value}
        maxLength={MAX_LENGTH}
        autoComplete="off"
        placeholder="Ex.: Lisboa, Portugal"
        {...combobox.inputProps}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onChange={(event) => {
          onChange(event.target.value)
          combobox.handleQueryChange(event.target.value)
        }}
        onBlur={() => {
          combobox.close()
          onBlur?.()
        }}
      />
      {combobox.expanded ? (
        <SuggestionListbox id={combobox.listId} label="Sugestões de destino">
          {combobox.suggestions.map((suggestion, index) => {
            const option = combobox.getOptionProps(index, suggestion)
            return (
              <li
                key={suggestion.id}
                {...option}
                className={cn(
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-sm px-3 text-[0.9375rem]',
                  option['aria-selected'] && 'bg-accent text-accent-foreground',
                )}
              >
                <MapPin
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                  strokeWidth={1.5}
                />
                {suggestion.label}
              </li>
            )
          })}
        </SuggestionListbox>
      ) : null}
      <p role="status" className="sr-only">
        {combobox.announcement}
      </p>
    </div>
  )
}
