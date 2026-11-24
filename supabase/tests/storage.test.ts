// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addMember, createTestDb, createTrip, mutateAs, queryAs, signUp } from './harness.ts'

const RLS_VIOLATION = { code: '42501', message: expect.stringMatching(/row-level security/) }
const BUCKET = 'trip-covers'

let db: PGlite

beforeAll(async () => {
  db = await createTestDb()
}, 60_000)

afterAll(async () => {
  await db.close()
})

/** Simula o upload (a Storage API grava em storage.objects com o JWT do usuário). */
function upload(userId: string, name: string, bucket = BUCKET): Promise<number> {
  return mutateAs(
    db,
    userId,
    'insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)',
    [bucket, name, userId],
  )
}

async function setup() {
  const owner = await signUp(db, 'owner')
  const editor = await signUp(db, 'editor')
  const viewer = await signUp(db, 'viewer')
  const outsider = await signUp(db, 'outsider')
  const trip = await createTrip(db, owner)
  await addMember(db, owner, trip, editor, 'editor')
  await addMember(db, owner, trip, viewer, 'viewer')
  return { owner, editor, viewer, outsider, trip }
}

describe('bucket trip-covers', () => {
  it('é privado, limitado a 5 MB e a imagens jpeg/png/webp', async () => {
    const rows = (
      await db.query<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>(
        'select public, file_size_limit, allowed_mime_types from storage.buckets where id = $1',
        [BUCKET],
      )
    ).rows
    expect(rows).toEqual([
      {
        public: false,
        file_size_limit: 5 * 1024 * 1024,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
      },
    ])
  })

  it('editor e owner enviam; viewer e não membro não', async () => {
    const { owner, editor, viewer, outsider, trip } = await setup()

    expect(await upload(editor, `${trip}/editor.jpg`)).toBe(1)
    expect(await upload(owner, `${trip}/owner.png`)).toBe(1)
    await expect(upload(viewer, `${trip}/viewer.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(upload(outsider, `${trip}/outsider.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('membros leem (inclusive viewer); não membro não lê', async () => {
    const { editor, viewer, outsider, trip } = await setup()
    await upload(editor, `${trip}/capa.webp`)
    const select = 'select name from storage.objects where bucket_id = $1 and name = $2'

    expect(await queryAs(db, viewer, select, [BUCKET, `${trip}/capa.webp`])).toHaveLength(1)
    expect(await queryAs(db, editor, select, [BUCKET, `${trip}/capa.webp`])).toHaveLength(1)
    expect(await queryAs(db, outsider, select, [BUCKET, `${trip}/capa.webp`])).toHaveLength(0)
    expect(await queryAs(db, outsider, 'select * from storage.objects')).toHaveLength(0)
  })

  it.each([
    'nao-e-uuid/capa.jpg',
    'capa.jpg',
    '../capa.jpg',
    '00000000-0000-0000-0000-00000000000g/capa.jpg',
  ])('nega caminho inválido %j sem erro de cast', async (name) => {
    const { editor } = await setup()
    await expect(upload(editor, name)).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('nega subpastas e nome de arquivo vazio', async () => {
    const { editor, trip } = await setup()
    await expect(upload(editor, `${trip}/sub/capa.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
    await expect(upload(editor, `${trip}/`)).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('editor de uma viagem não envia para a pasta de outra', async () => {
    const { editor } = await setup()
    const other = await setup()
    await expect(upload(editor, `${other.trip}/intruso.jpg`)).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('as políticas valem só para o bucket trip-covers', async () => {
    const { editor, trip } = await setup()
    await db.query(
      "insert into storage.buckets (id, name) values ('outro', 'outro') on conflict do nothing",
    )
    await expect(upload(editor, `${trip}/capa.jpg`, 'outro')).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('viewer não apaga nem renomeia; editor apaga', async () => {
    const { editor, viewer, trip } = await setup()
    await upload(editor, `${trip}/capa.jpg`)
    const name = `${trip}/capa.jpg`

    expect(
      await mutateAs(db, viewer, 'delete from storage.objects where bucket_id = $1 and name = $2', [
        BUCKET,
        name,
      ]),
    ).toBe(0)
    expect(
      await mutateAs(
        db,
        viewer,
        "update storage.objects set name = name || '.bak' where bucket_id = $1 and name = $2",
        [BUCKET, name],
      ),
    ).toBe(0)
    expect(
      await mutateAs(db, editor, 'delete from storage.objects where bucket_id = $1 and name = $2', [
        BUCKET,
        name,
      ]),
    ).toBe(1)
  })

  it('editor não move um objeto para a pasta de outra viagem', async () => {
    const { editor, trip } = await setup()
    const other = await setup()
    await upload(editor, `${trip}/capa.jpg`)
    await expect(
      mutateAs(
        db,
        editor,
        'update storage.objects set name = $1 where bucket_id = $2 and name = $3',
        [`${other.trip}/capa.jpg`, BUCKET, `${trip}/capa.jpg`],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
  })

  it('nega trip_id em maiúsculas (id::text é minúsculo, como no CHECK de cover_path)', async () => {
    const { editor, trip } = await setup()
    await expect(upload(editor, `${trip.toUpperCase()}/capa.jpg`)).rejects.toMatchObject(
      RLS_VIOLATION,
    )
    expect(await upload(editor, `${trip}/capa.jpg`)).toBe(1)
  })

  it('editor não move um objeto para outro bucket', async () => {
    const { editor, trip } = await setup()
    await db.query(
      "insert into storage.buckets (id, name) values ('outro', 'outro') on conflict do nothing",
    )
    await upload(editor, `${trip}/capa.jpg`)
    await expect(
      mutateAs(
        db,
        editor,
        "update storage.objects set bucket_id = 'outro' where bucket_id = $1 and name = $2",
        [BUCKET, `${trip}/capa.jpg`],
      ),
    ).rejects.toMatchObject(RLS_VIOLATION)
    const rows = (
      await db.query<{ bucket_id: string }>(
        'select bucket_id from storage.objects where name = $1',
        [`${trip}/capa.jpg`],
      )
    ).rows
    expect(rows).toEqual([{ bucket_id: BUCKET }])
  })

  describe('upsert (upload com upsert: true)', () => {
    const upsert = `insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)
       on conflict (bucket_id, name) do update set owner = excluded.owner`

    it('editor sobrescreve a capa da própria viagem', async () => {
      const { owner, editor, trip } = await setup()
      await upload(owner, `${trip}/capa.jpg`)
      expect(await mutateAs(db, editor, upsert, [BUCKET, `${trip}/capa.jpg`, editor])).toBe(1)
      const rows = (
        await db.query<{ owner: string }>('select owner from storage.objects where name = $1', [
          `${trip}/capa.jpg`,
        ])
      ).rows
      expect(rows).toEqual([{ owner: editor }])
    })

    it('editor não sobrescreve objeto de outra viagem', async () => {
      const { editor } = await setup()
      const other = await setup()
      await upload(other.owner, `${other.trip}/capa.jpg`)
      await expect(
        mutateAs(db, editor, upsert, [BUCKET, `${other.trip}/capa.jpg`, editor]),
      ).rejects.toMatchObject(RLS_VIOLATION)
      const rows = (
        await db.query<{ owner: string }>('select owner from storage.objects where name = $1', [
          `${other.trip}/capa.jpg`,
        ])
      ).rows
      expect(rows).toEqual([{ owner: other.owner }])
    })

    it('upsert não move o objeto para a pasta de outra viagem', async () => {
      const { editor, trip } = await setup()
      const other = await setup()
      await upload(editor, `${trip}/capa.jpg`)
      await expect(
        mutateAs(
          db,
          editor,
          `insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)
           on conflict (bucket_id, name) do update set name = $4`,
          [BUCKET, `${trip}/capa.jpg`, editor, `${other.trip}/capa.jpg`],
        ),
      ).rejects.toMatchObject(RLS_VIOLATION)
    })

    it('viewer não faz upsert na capa da própria viagem', async () => {
      const { editor, viewer, trip } = await setup()
      await upload(editor, `${trip}/capa.jpg`)
      await expect(
        mutateAs(db, viewer, upsert, [BUCKET, `${trip}/capa.jpg`, viewer]),
      ).rejects.toMatchObject(RLS_VIOLATION)
    })
  })
})
