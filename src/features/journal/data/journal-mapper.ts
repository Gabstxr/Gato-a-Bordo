import type { Tables } from '@/types/database'

/** Colunas lidas de `journal_entries` (iguais ao `JOURNAL_SELECT`). */
export type JournalRow = Pick<
  Tables<'journal_entries'>,
  'id' | 'trip_id' | 'day' | 'title' | 'body' | 'photo_paths' | 'created_by' | 'created_at'
>

/** Entrada do diário no formato da interface. */
export interface JournalEntryView {
  id: string
  tripId: string
  /** `YYYY-MM-DD` */
  day: string
  title: string | null
  body: string
  photoPaths: string[]
  /** `null` quando a conta do autor foi apagada. */
  createdBy: string | null
  /** ISO 8601 */
  createdAt: string
}

export function mapJournalRow(row: JournalRow): JournalEntryView {
  return {
    id: row.id,
    tripId: row.trip_id,
    day: row.day,
    title: row.title,
    body: row.body,
    photoPaths: row.photo_paths,
    createdBy: row.created_by,
    createdAt: row.created_at,
  }
}
