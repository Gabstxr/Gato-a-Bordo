import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UnsplashPhoto, UnsplashService } from '@/lib/unsplash'

import { CoverPicker } from './cover-picker'
import type { CoverChoice } from './types'

function Harness({ unsplash = null }: { unsplash?: UnsplashService | null }) {
  const [cover, setCover] = useState<CoverChoice | null>(null)
  return <CoverPicker value={cover} onChange={setCover} unsplash={unsplash} />
}

beforeEach(() => {
  // jsdom não implementa URLs de objeto.
  URL.createObjectURL = vi.fn(() => 'blob:teste')
  URL.revokeObjectURL = vi.fn()
})

const photo = () => new File(['x'], 'praia.webp', { type: 'image/webp' })
const gif = () => new File(['x'], 'anim.gif', { type: 'image/gif' })
const big = () =>
  new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.png', { type: 'image/png' })

const PHOTO: UnsplashPhoto = {
  id: 'p1',
  description: 'Praia ao amanhecer',
  imageUrl: 'https://images.unsplash.com/photo-1?w=1080&q=80',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  photographerName: 'Ana Souza',
  photographerUrl: 'https://unsplash.com/@ana?utm_source=tripbook&utm_medium=referral',
  downloadLocation: 'https://api.unsplash.com/photos/p1/download',
}

function fakeUnsplash(photos: UnsplashPhoto[] = [PHOTO]) {
  return {
    search: vi.fn(() => Promise.resolve({ photos, totalPages: 1 })),
    trackDownload: vi.fn(() => Promise.resolve()),
  } satisfies UnsplashService
}

describe('CoverPicker: arquivo', () => {
  it('o input tem um único rótulo acessível e o grupo tem nome', () => {
    render(<Harness />)
    const input = screen.getByLabelText(/Escolher uma foto/)
    expect(input).toBeInstanceOf(HTMLInputElement)
    expect(input instanceof HTMLInputElement ? input.labels?.length : 0).toBe(1)
    expect(screen.getByRole('group', { name: /Foto de capa/ })).toBeInTheDocument()
  })

  it('sem chave do Unsplash, a aba de busca não aparece', () => {
    render(<Harness />)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('mostra a prévia e, ao remover, devolve o foco à aba ativa', async () => {
    const user = userEvent.setup()
    render(<Harness unsplash={fakeUnsplash()} />)

    await user.upload(screen.getByLabelText(/Escolher uma foto/), photo())
    expect(screen.getByRole('img', { name: /Pré-visualização/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remover' }))
    expect(screen.queryByRole('img', { name: /Pré-visualização/ })).not.toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Enviar imagem' })).toHaveFocus()
  })

  it('arquivo inválido com uma foto já escolhida: avisa que a anterior foi mantida', async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)

    await user.upload(screen.getByLabelText(/Escolher uma foto/), photo())
    await user.upload(screen.getByLabelText(/Trocar a foto/), gif())

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escolha uma imagem JPEG, PNG ou WebP. A foto escolhida antes foi mantida.',
    )
    expect(screen.getByText('praia.webp')).toBeInTheDocument()
  })

  it('arquivo inválido sem foto anterior: só o motivo', async () => {
    const user = userEvent.setup({ applyAccept: false })
    render(<Harness />)

    await user.upload(screen.getByLabelText(/Escolher uma foto/), gif())
    expect(screen.getByRole('alert')).toHaveTextContent(/^Escolha uma imagem JPEG, PNG ou WebP\.$/)
  })

  it('arrastar e soltar uma imagem escolhe a capa', () => {
    render(<Harness />)
    const zone = screen.getByText('Escolher uma foto').closest('label')
    if (!zone) throw new Error('zona de soltar não encontrada')

    fireEvent.dragOver(zone, { dataTransfer: { files: [photo()] } })
    fireEvent.drop(zone, { dataTransfer: { files: [photo()] } })

    expect(screen.getByRole('img', { name: /Pré-visualização/ })).toBeInTheDocument()
    expect(screen.getByText('praia.webp')).toBeInTheDocument()
  })

  it('soltar arquivo grande demais mostra o erro de 5 MB', () => {
    render(<Harness />)
    const zone = screen.getByText('Escolher uma foto').closest('label')
    if (!zone) throw new Error('zona de soltar não encontrada')

    fireEvent.drop(zone, { dataTransfer: { files: [big()] } })

    expect(screen.getByRole('alert')).toHaveTextContent('A imagem precisa ter no máximo 5 MB.')
  })

  it('colar uma imagem (Ctrl+V) escolhe a capa', () => {
    render(<Harness />)
    const input = screen.getByLabelText(/Escolher uma foto/)

    fireEvent.paste(input, { clipboardData: { files: [photo()], items: [] } })

    expect(screen.getByRole('img', { name: /Pré-visualização/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Imagem colada como capa.')
  })

  it('colar texto (sem imagem) não faz nada', () => {
    render(<Harness />)
    fireEvent.paste(screen.getByLabelText(/Escolher uma foto/), {
      clipboardData: { files: [], items: [] },
    })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /Pré-visualização/ })).not.toBeInTheDocument()
  })

  it('colar imagem de tipo não aceito (gif) mostra o motivo', () => {
    render(<Harness />)
    fireEvent.paste(screen.getByLabelText(/Escolher uma foto/), {
      clipboardData: { files: [gif()], items: [] },
    })
    expect(screen.getByRole('alert')).toHaveTextContent('Escolha uma imagem JPEG, PNG ou WebP.')
  })
})

describe('CoverPicker: Unsplash', () => {
  async function openAndSearch(service: UnsplashService) {
    const user = userEvent.setup()
    render(<Harness unsplash={service} />)
    await user.click(screen.getByRole('tab', { name: 'Buscar no Unsplash' }))
    await user.type(screen.getByRole('searchbox', { name: /Buscar fotos/ }), 'praia{Enter}')
    return user
  }

  it('busca, mostra a grade; escolher mostra o crédito sem disparar o download_location', async () => {
    const service = fakeUnsplash()
    const user = await openAndSearch(service)

    expect(service.search).toHaveBeenCalledWith('praia', 1)
    await user.click(await screen.findByRole('button', { name: /Praia ao amanhecer/ }))

    // O download só é registrado depois de criar a viagem (ver new-trip-form.test.tsx).
    expect(service.trackDownload).not.toHaveBeenCalled()
    const profile = screen.getByRole('link', { name: /Ana Souza/ })
    expect(profile).toHaveAttribute('href', PHOTO.photographerUrl)
    const home = screen.getByRole('link', { name: /Unsplash/ })
    expect(home.getAttribute('href')).toContain('utm_source=tripbook&utm_medium=referral')
    expect(screen.getByRole('img', { name: /Pré-visualização/ })).toHaveAttribute(
      'src',
      PHOTO.imageUrl,
    )
  })

  it('sem resultados: mensagem útil', async () => {
    await openAndSearch(fakeUnsplash([]))
    expect(await screen.findByText(/Nenhuma foto encontrada para “praia”/)).toBeInTheDocument()
  })

  it('falha na busca: mensagem e tentar de novo', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const service = {
      search: vi
        .fn<UnsplashService['search']>()
        .mockRejectedValueOnce(new Error('limite'))
        .mockResolvedValue({ photos: [PHOTO], totalPages: 1 }),
      trackDownload: vi.fn(() => Promise.resolve()),
    } satisfies UnsplashService
    const user = await openAndSearch(service)

    expect(await screen.findByText(/Não foi possível buscar fotos agora/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByRole('button', { name: /Praia ao amanhecer/ })).toBeInTheDocument()
  })
})
