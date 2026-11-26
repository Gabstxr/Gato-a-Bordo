import { describe, expect, it } from 'vitest'

import {
  buildJournalPhotoName,
  buildJournalPhotoPath,
  journalEntryFolder,
  journalPhotoExtension,
  validateJournalPhoto,
} from './journal-photos'

const TRIP = '6f1c2b1e-1d2a-4c3b-8a4e-0123456789ab'
const ENTRY = '11111111-2222-4333-8444-555555555555'
const UUID = 'AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE'

describe('extensão e nome do arquivo', () => {
  it('jpeg vira jpg; png e webp ficam como estão; outros tipos não têm extensão', () => {
    expect(journalPhotoExtension({ type: 'image/jpeg' })).toBe('jpg')
    expect(journalPhotoExtension({ type: 'image/png' })).toBe('png')
    expect(journalPhotoExtension({ type: 'image/webp' })).toBe('webp')
    expect(journalPhotoExtension({ type: 'image/gif' })).toBeNull()
    expect(journalPhotoExtension({ type: '' })).toBeNull()
    expect(journalPhotoExtension({ type: 'toString' })).toBeNull()
  })

  it('nome = uuid em minúsculas + extensão coerente com o tipo', () => {
    expect(buildJournalPhotoName({ type: 'image/jpeg' }, UUID)).toBe(
      'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.jpg',
    )
    expect(buildJournalPhotoName({ type: 'image/webp' }, UUID)).toBe(
      'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp',
    )
    expect(buildJournalPhotoName({ type: 'application/pdf' }, UUID)).toBeNull()
  })

  it('o nome gerado segue a regra do banco', () => {
    const name = buildJournalPhotoName({ type: 'image/png' }, crypto.randomUUID())
    expect(name).toMatch(/^[a-z0-9][a-z0-9._-]*\.(jpg|jpeg|png|webp)$/)
  })
})

describe('caminho', () => {
  it('pasta e caminho seguem <trip>/<entrada>/<nome>', () => {
    expect(journalEntryFolder(TRIP, ENTRY)).toBe(`${TRIP}/${ENTRY}`)
    expect(buildJournalPhotoPath(TRIP, ENTRY, 'a.jpg')).toBe(`${TRIP}/${ENTRY}/a.jpg`)
  })
})

describe('validateJournalPhoto', () => {
  it('aceita jpeg, png e webp até 8 MB', () => {
    const limit = 8 * 1024 * 1024
    expect(validateJournalPhoto({ type: 'image/jpeg', size: 1 })).toBeNull()
    expect(validateJournalPhoto({ type: 'image/png', size: limit })).toBeNull()
    expect(validateJournalPhoto({ type: 'image/webp', size: 10 })).toBeNull()
  })

  it('recusa tipo e tamanho inválidos, com mensagem', () => {
    expect(validateJournalPhoto({ type: 'image/gif', size: 1 })).toMatch(/JPEG, PNG ou WebP/)
    expect(validateJournalPhoto({ type: 'image/png', size: 8 * 1024 * 1024 + 1 })).toMatch(/8 MB/)
  })
})
