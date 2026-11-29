/**
 * Arquivos de uma viagem no Storage (Deno, Edge Functions). Usado por delete-account e
 * delete-trip: SQL não apaga objeto do Storage, então quem apaga a viagem limpa as pastas.
 * Recebe o cliente admin (service_role), que só existe dentro das Edge Functions.
 */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

const BUCKETS_BY_DEPTH = [
  { bucket: 'trip-covers', depth: 1 }, // <trip_id>/<arquivo>
  { bucket: 'trip-journal', depth: 2 }, // <trip_id>/<entry_id>/<arquivo>
] as const
const PAGE_SIZE = 100

/** Caminhos de todos os arquivos sob `prefix`, descendo `depth` níveis de pasta. */
async function listFiles(
  admin: SupabaseClient,
  bucket: string,
  prefix: string,
  depth: number,
): Promise<string[]> {
  const paths: string[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: PAGE_SIZE, offset })
    if (error) throw error
    for (const item of data) {
      const path = `${prefix}/${item.name}`
      // Pasta: id null na Storage API.
      if (item.id === null) {
        if (depth > 1) paths.push(...(await listFiles(admin, bucket, path, depth - 1)))
      } else {
        paths.push(path)
      }
    }
    if (data.length < PAGE_SIZE) return paths
  }
}

/** Apaga as pastas `<trip_id>/` de trip-covers e trip-journal. */
export async function removeTripFiles(admin: SupabaseClient, tripId: string): Promise<void> {
  for (const { bucket, depth } of BUCKETS_BY_DEPTH) {
    const paths = await listFiles(admin, bucket, tripId, depth)
    for (let i = 0; i < paths.length; i += PAGE_SIZE) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + PAGE_SIZE))
      if (error) throw error
    }
  }
}
