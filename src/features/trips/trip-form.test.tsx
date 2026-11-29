import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UnsplashPhoto, UnsplashService } from '@/lib/unsplash'

import { TripForm } from './trip-form'

/** Nome acessível do botão do dia (evita casar "13" ao buscar "3"). */
function maio(day: number) {
  return new RegExp(`(^| )${String(day)} de maio de 2027`)
}

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  vi.stubEnv('VITE_UNSPLASH_ACCESS_KEY', '')
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 4, 1) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('TripForm', () => {
  it('sem chaves do Google/Unsplash: destino é texto livre e não há aba do Unsplash', () => {
    render(<TripForm onSubmit={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Destino' })).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('envia sem datas: erro ligado ao campo de datas', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<TripForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa')
    await user.click(screen.getByRole('button', { name: 'Criar viagem' }))

    const trigger = await screen.findByRole('button', { name: /Datas/ })
    expect(trigger).toHaveAttribute('aria-invalid', 'true')
    expect(trigger).toHaveAccessibleDescription(/Escolha a data/)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('preenche, escolhe o intervalo e envia os valores com os nomes do schema', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve({ ok: true as const }))
    render(<TripForm onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa, Portugal')
    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: maio(3) }))
    await user.click(screen.getByRole('button', { name: maio(10) }))
    await user.click(screen.getByRole('button', { name: 'Criar viagem' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(onSubmit).toHaveBeenCalledWith(
      {
        title: 'Férias',
        destination: 'Lisboa, Portugal',
        startDate: '2027-05-03',
        endDate: '2027-05-10',
        currency: 'BRL',
        budgetCents: null,
      },
      null,
      false,
    )
  })

  it('o nome acessível do botão de datas inclui o resumo escolhido', async () => {
    const user = userEvent.setup()
    render(<TripForm onSubmit={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: maio(3) }))
    await user.click(screen.getByRole('button', { name: maio(10) }))
    expect(screen.getByRole('button', { name: /Datas.*de mai.*2027.*8 dias/ })).toBeInTheDocument()
  })

  it('erro de data no envio leva o foco ao botão de datas', async () => {
    const user = userEvent.setup()
    render(<TripForm onSubmit={vi.fn()} />)
    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa')
    await user.click(screen.getByRole('button', { name: 'Criar viagem' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Datas/ })).toHaveFocus()
    })
  })
})

const PHOTO: UnsplashPhoto = {
  id: 'p1',
  description: 'Praia',
  imageUrl: 'https://images.unsplash.com/photo-1?w=1080',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  photographerName: 'Ana Souza',
  photographerUrl: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
  downloadLocation: 'https://api.unsplash.com/photos/p1/download',
}

describe('TripForm: download do Unsplash', () => {
  function service(): UnsplashService & { trackDownload: ReturnType<typeof vi.fn> } {
    return {
      search: vi.fn(() =>
        Promise.resolve({ photos: [PHOTO, { ...PHOTO, id: 'p2' }], totalPages: 1 }),
      ),
      trackDownload: vi.fn(() => Promise.resolve()),
    }
  }

  async function chooseTwoPhotos(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: 'Buscar no Unsplash' }))
    await user.type(screen.getByRole('searchbox', { name: /Buscar fotos/ }), 'praia{Enter}')
    const photos = await screen.findAllByRole('button', { name: /Praia|Foto de Ana/ })
    await user.click(photos[0] as HTMLElement)
    await user.click(photos[1] as HTMLElement)
  }

  it('escolher várias fotos e criar: 1 download, só da foto usada', async () => {
    const user = userEvent.setup()
    const unsplash = service()
    const onSubmit = vi.fn(() => Promise.resolve({ ok: true as const }))
    render(<TripForm onSubmit={onSubmit} unsplash={unsplash} />)
    await chooseTwoPhotos(user)
    expect(unsplash.trackDownload).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa')
    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: maio(3) }))
    await user.click(screen.getByRole('button', { name: maio(10) }))
    await user.click(screen.getByRole('button', { name: 'Criar viagem' }))

    await waitFor(() => {
      expect(unsplash.trackDownload).toHaveBeenCalledTimes(1)
    })
    expect(unsplash.trackDownload).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }))
  })

  it('criação recusada pelo servidor: nenhum download é registrado', async () => {
    const user = userEvent.setup()
    const unsplash = service()
    const onSubmit = vi.fn(() => Promise.resolve({ ok: false as const, message: 'Falhou.' }))
    render(<TripForm onSubmit={onSubmit} unsplash={unsplash} />)
    await chooseTwoPhotos(user)
    await user.type(screen.getByLabelText('Título'), 'Férias')
    await user.type(screen.getByRole('combobox', { name: 'Destino' }), 'Lisboa')
    await user.click(screen.getByRole('button', { name: /Datas/ }))
    await user.click(screen.getByRole('button', { name: maio(3) }))
    await user.click(screen.getByRole('button', { name: maio(10) }))
    await user.click(screen.getByRole('button', { name: 'Criar viagem' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalled()
    })
    expect(unsplash.trackDownload).not.toHaveBeenCalled()
  })
})

describe('TripForm: edição', () => {
  const EDIT_VALUES = {
    title: 'Férias',
    destination: 'Lisboa',
    startDate: '2027-05-03',
    endDate: '2027-05-10',
    currency: 'EUR' as const,
    budget: '',
  }

  it('mostra a capa atual; "Remover capa" envia removeCover = true', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve({ ok: true as const }))
    render(
      <TripForm
        onSubmit={onSubmit}
        defaultValues={EDIT_VALUES}
        currentCover={{ kind: 'storage', url: 'https://cdn.example/c.webp', path: 'x/c.webp' }}
        submitLabel="Salvar mudanças"
      />,
    )

    expect(screen.getByRole('img', { name: 'Capa atual da viagem' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Remover capa' }))
    expect(screen.getByText('A capa atual será removida ao salvar.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ currency: 'EUR' }), null, true)
  })

  it('"Manter a capa" desfaz a remoção', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(() => Promise.resolve({ ok: true as const }))
    render(
      <TripForm
        onSubmit={onSubmit}
        defaultValues={EDIT_VALUES}
        currentCover={{ kind: 'storage', url: 'https://cdn.example/c.webp', path: 'x/c.webp' }}
        submitLabel="Salvar mudanças"
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Remover capa' }))
    await user.click(screen.getByRole('button', { name: 'Manter a capa' }))
    await user.click(screen.getByRole('button', { name: 'Salvar mudanças' }))

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1)
    })
    expect(onSubmit).toHaveBeenCalledWith(expect.anything(), null, false)
  })
})
