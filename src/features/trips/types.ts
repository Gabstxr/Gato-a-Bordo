/**
 * Viagem, como a interface a consome.
 * TODO: quando os tipos do Supabase forem gerados (src/types/database.ts), derivar daqui
 * a partir da linha de `trips` em vez de manter a declaração manual.
 */
export interface Trip {
  id: string
  title: string
  destination: string
  /** `YYYY-MM-DD` */
  startDate: string
  /** `YYYY-MM-DD` */
  endDate: string
  coverUrl?: string
}
