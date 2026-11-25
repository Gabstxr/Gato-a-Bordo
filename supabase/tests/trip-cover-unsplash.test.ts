// @vitest-environment node
/**
 * Capa do Unsplash em trips: cover_url (hotlink), cover_credit_name e cover_credit_url.
 */
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  addMember,
  createTestDb,
  createTrip,
  mutateAs,
  queryAs,
  queryAsAnon,
  signUp,
} from './harness.ts'

const CHECK_VIOLATION = { code: '23514' }

const PHOTO =
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?ixid=M3wxMjA3fDB8MXxzZWFyY2h8&ixlib=rb-4.0.3&w=1080&q=80'
const CREDIT_URL = 'https://unsplash.com/@fotografa?utm_source=tripbook&utm_medium=referral'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

interface Cover {
  cover_url: string | null
  cover_credit_name: string | null
  cover_credit_url: string | null
  cover_path?: string | null
}

const valid: Cover = {
  cover_url: PHOTO,
  cover_credit_name: 'Ana Fotógrafa',
  cover_credit_url: CREDIT_URL,
}

function insertTrip(userId: string, cover: Cover) {
  return queryAs<{ id: string }>(
    db,
    userId,
    `insert into public.trips
       (title, destination, start_date, end_date, cover_url, cover_credit_name, cover_credit_url)
     values ('Viagem', 'Lisboa', '2027-01-10', '2027-01-20', $1, $2, $3)
     returning id`,
    [cover.cover_url, cover.cover_credit_name, cover.cover_credit_url],
  )
}

function updateCover(userId: string, trip: string, cover: Cover) {
  return mutateAs(
    db,
    userId,
    `update public.trips
        set cover_url = $2, cover_credit_name = $3, cover_credit_url = $4,
            cover_path = coalesce($5, cover_path)
      where id = $1`,
    [
      trip,
      cover.cover_url,
      cover.cover_credit_name,
      cover.cover_credit_url,
      cover.cover_path ?? null,
    ],
  )
}

describe('capa do Unsplash', () => {
  it('aceita foto e crédito válidos na criação e lê de volta', async () => {
    const owner = await signUp(db, 'owner')
    const rows = await insertTrip(owner, valid)
    const id = rows[0]?.id
    expect(id).toBeDefined()
    const read = await queryAs(
      db,
      owner,
      'select cover_url, cover_credit_name, cover_credit_url, cover_path from public.trips where id = $1',
      [id],
    )
    expect(read).toEqual([{ ...valid, cover_path: null }])
  })

  it.each<[string, Partial<Cover>]>([
    ['http', { cover_url: PHOTO.replace('https://', 'http://') }],
    ['outro host', { cover_url: 'https://evil.example.com/photo.jpg' }],
    ['host com sufixo', { cover_url: 'https://images.unsplash.com.evil.com/photo.jpg' }],
    ['host com userinfo', { cover_url: 'https://images.unsplash.com@evil.com/photo.jpg' }],
    ['plus.unsplash', { cover_url: 'https://plus.unsplash.com/premium_photo-1' }],
    ['javascript:', { cover_url: 'javascript:alert(1)' }],
    ['sem caminho', { cover_url: 'https://images.unsplash.com/' }],
    ['com espaço', { cover_url: 'https://images.unsplash.com/photo 1' }],
    ['com aspas', { cover_url: 'https://images.unsplash.com/photo"onerror="x' }],
    ['URL longa', { cover_url: `https://images.unsplash.com/${'a'.repeat(2000)}` }],
    ['crédito sem nome', { cover_credit_name: null }],
    ['crédito sem URL', { cover_credit_url: null }],
    ['nome em branco', { cover_credit_name: '   ' }],
    ['nome longo', { cover_credit_name: 'a'.repeat(121) }],
    ['URL do crédito em outro host', { cover_credit_url: 'https://evil.example.com/@x' }],
    ['URL do crédito http', { cover_credit_url: 'http://unsplash.com/@x' }],
    ['URL do crédito javascript:', { cover_credit_url: 'javascript:alert(1)' }],
    ['crédito sem foto', { cover_url: null }],
  ])('recusa: %s', async (_label, patch) => {
    const owner = await signUp(db, 'owner')
    await expect(insertTrip(owner, { ...valid, ...patch })).rejects.toMatchObject(CHECK_VIOLATION)
  })

  it('recusa cover_path e cover_url juntos; troca de fonte zera a outra no mesmo UPDATE', async () => {
    const owner = await signUp(db, 'owner')
    const trip = await createTrip(db, owner)
    expect(
      await mutateAs(db, owner, 'update public.trips set cover_path = $2 where id = $1', [
        trip,
        `${trip}/cover.jpg`,
      ]),
    ).toBe(1)
    await expect(updateCover(owner, trip, valid)).rejects.toMatchObject(CHECK_VIOLATION)
    expect(
      await mutateAs(
        db,
        owner,
        `update public.trips
            set cover_path = null, cover_url = $2, cover_credit_name = $3, cover_credit_url = $4
          where id = $1`,
        [trip, valid.cover_url, valid.cover_credit_name, valid.cover_credit_url],
      ),
    ).toBe(1)
  })

  it('owner e editor atualizam; viewer e não membro não (0 linhas)', async () => {
    const owner = await signUp(db, 'owner')
    const editor = await signUp(db, 'editor')
    const viewer = await signUp(db, 'viewer')
    const outsider = await signUp(db, 'outsider')
    const trip = await createTrip(db, owner)
    await addMember(db, owner, trip, editor, 'editor')
    await addMember(db, owner, trip, viewer, 'viewer')

    expect(await updateCover(owner, trip, valid)).toBe(1)
    expect(await updateCover(editor, trip, { ...valid, cover_credit_name: 'Outra' })).toBe(1)
    expect(await updateCover(viewer, trip, { ...valid, cover_credit_name: 'Viewer' })).toBe(0)
    expect(await updateCover(outsider, trip, { ...valid, cover_credit_name: 'Fora' })).toBe(0)

    const [row] = (
      await db.query<{ name: string }>(
        'select cover_credit_name as name from public.trips where id = $1',
        [trip],
      )
    ).rows
    expect(row?.name).toBe('Outra')

    // Remover a capa: os três campos juntos.
    expect(
      await updateCover(editor, trip, {
        cover_url: null,
        cover_credit_name: null,
        cover_credit_url: null,
      }),
    ).toBe(1)
  })

  it('anon não lê nem grava; grants por coluna iguais aos de cover_path', async () => {
    await expect(queryAsAnon(db, 'select cover_url from public.trips')).rejects.toMatchObject({
      code: '42501',
    })
    const privileges = (
      await db.query(
        `select c as column,
                has_column_privilege('authenticated', 'public.trips', c, 'INSERT') as ins,
                has_column_privilege('authenticated', 'public.trips', c, 'UPDATE') as upd,
                has_column_privilege('authenticated', 'public.trips', c, 'SELECT') as sel,
                has_column_privilege('anon', 'public.trips', c, 'SELECT') as anon_sel
           from unnest(array['cover_path', 'cover_url', 'cover_credit_name', 'cover_credit_url']) c`,
      )
    ).rows
    const expected = { ins: true, upd: true, sel: true, anon_sel: false }
    expect(privileges).toEqual([
      { column: 'cover_path', ...expected },
      { column: 'cover_url', ...expected },
      { column: 'cover_credit_name', ...expected },
      { column: 'cover_credit_url', ...expected },
    ])
  })
})
