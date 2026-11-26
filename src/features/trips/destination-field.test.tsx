import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { formatPlaceLabel, type PlacesService } from '@/lib/google-places'

import { DestinationField } from './destination-field'

function Harness({ places, onSubmit }: { places: PlacesService | null; onSubmit?: () => void }) {
  const [value, setValue] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.()
      }}
    >
      <label htmlFor="d">Destino</label>
      <DestinationField id="d" value={value} onChange={setValue} places={places} />
    </form>
  )
}

function fakePlaces(labels = ['Salvador, BA', 'Salvador, El Salvador']) {
  return {
    suggest: vi.fn<PlacesService['suggest']>(() =>
      Promise.resolve(labels.map((label, index) => ({ id: String(index), label }))),
    ),
    endSession: vi.fn<PlacesService['endSession']>(),
  } satisfies PlacesService
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

function setup() {
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
}

async function flush(ms = 300) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

async function typeAndWait(text: string) {
  const user = setup()
  await user.type(screen.getByRole('combobox', { name: 'Destino' }), text)
  await flush()
  return user
}

describe('formatPlaceLabel', () => {
  it('Brasil: "Cidade, Estado" (sem o país)', () => {
    expect(formatPlaceLabel('Salvador, BA, Brasil')).toBe('Salvador, BA')
    expect(formatPlaceLabel('São Paulo - SP, Brasil')).toBe('São Paulo, SP')
  })
  it('fora do Brasil: mantém o país', () => {
    expect(formatPlaceLabel('Lisboa, Portugal')).toBe('Lisboa, Portugal')
    expect(formatPlaceLabel('Paris, Île-de-France, França')).toBe('Paris, Île-de-France, França')
  })
  it('país sozinho e repetições', () => {
    expect(formatPlaceLabel('Brasil')).toBe('Brasil')
    expect(formatPlaceLabel('Roma, Roma, Itália')).toBe('Roma, Itália')
  })
})

describe('DestinationField', () => {
  it('só busca com 2+ letras, após o debounce, e anuncia a quantidade', async () => {
    const places = fakePlaces()
    render(<Harness places={places} />)
    const input = screen.getByRole('combobox', { name: 'Destino' })
    const user = setup()

    await user.type(input, 'S')
    await flush(400)
    expect(places.suggest).not.toHaveBeenCalled()

    await user.type(input, 'al')
    expect(places.suggest).not.toHaveBeenCalled()
    await flush()
    expect(places.suggest).toHaveBeenCalledTimes(1)
    expect(places.suggest).toHaveBeenCalledWith('Sal')
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('2 sugestões disponíveis')
  })

  it('a lista diz que as sugestões vêm do Google, fora das opções', async () => {
    render(<Harness places={fakePlaces()} />)
    await typeAndWait('Salv')
    const note = screen.getByText('Sugestões do Google')
    expect(note).toHaveClass('text-xs', 'text-muted-foreground')
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByRole('listbox')).not.toContainElement(note)
  })

  it('setas + Enter escolhem (aria-activedescendant); sem opção ativa, Enter envia o form', async () => {
    const places = fakePlaces()
    const onSubmit = vi.fn()
    render(<Harness places={places} onSubmit={onSubmit} />)
    const user = await typeAndWait('Salv')
    const input = screen.getByRole('combobox', { name: 'Destino' })

    await user.keyboard('{ArrowDown}{ArrowDown}')
    const options = screen.getAllByRole('option')
    expect(input).toHaveAttribute('aria-activedescendant', options[1]?.id)
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowUp}{Enter}')

    expect(input).toHaveValue('Salvador, BA')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(places.endSession).toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('Esc fecha a lista e o texto livre continua valendo', async () => {
    render(<Harness places={fakePlaces()} />)
    const user = await typeAndWait('Salv')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Salv')
  })

  it('clicar numa sugestão preenche o campo', async () => {
    render(<Harness places={fakePlaces()} />)
    const user = await typeAndWait('Salv')
    await user.click(screen.getByRole('option', { name: /El Salvador/ }))
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Salvador, El Salvador')
  })

  it('sem serviço (sem chave): texto livre, sem lista nem erro', async () => {
    render(<Harness places={null} />)
    await typeAndWait('Lisboa')
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Lisboa')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('falha do serviço: segue como texto livre, sem mensagem de erro', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const places = {
      suggest: vi.fn<PlacesService['suggest']>(() => Promise.reject(new Error('rede'))),
      endSession: vi.fn<PlacesService['endSession']>(),
    } satisfies PlacesService
    render(<Harness places={places} />)
    await typeAndWait('Lisboa')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('Lisboa')
  })
})
