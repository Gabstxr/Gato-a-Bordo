/**
 * Edge Function delete-trip: o owner apaga uma viagem e os arquivos dela no Storage.
 *
 * Este arquivo não depende do Deno (os testes do Vitest o importam); `index.ts` liga as
 * dependências ao Supabase. Passos:
 *   1. O usuário vem do JWT do header Authorization, nunca do corpo.
 *   2. A viagem é apagada COM o token do usuário: a RLS (`trips_delete_owner`) confere que ele é
 *      owner. Não owner, viagem de outro ou inexistente: nenhuma linha some e a resposta é 404
 *      (não revela se a viagem existe). O cascade leva membros, convites, despesas, lugares,
 *      roteiro e diário.
 *   3. Responde 200 e, depois da resposta, com service_role, apaga as pastas `<trip_id>/` de
 *      trip-covers e trip-journal (muitas fotos levariam segundos; o app não espera). Falha aqui
 *      não desfaz a exclusão: fica no log, e os órfãos não são lidos por ninguém (as políticas
 *      exigem ser membro).
 *
 * Respostas: 200 { deleted: true } | 400 invalid_request | 401 not_authenticated
 *   | 404 trip_not_found | 405 method_not_allowed | 500 server_error.
 */

export interface DeleteTripDeps {
  /** Id do usuário dono do token, ou null se o token não vale. */
  getUserId: (accessToken: string) => Promise<string | null>
  /** Apaga a viagem como o usuário (RLS). true = apagou; false = nenhuma linha (não é owner). */
  deleteTripAsUser: (accessToken: string, tripId: string) => Promise<boolean>
  removeTripFiles: (tripId: string) => Promise<void>
  /** Roda a tarefa depois da resposta (EdgeRuntime.waitUntil); nos testes, na hora. */
  runAfterResponse: (task: Promise<void>) => void
  /** Registra só o contexto e a mensagem do erro (nunca token ou chave). */
  logError: (context: string, error: unknown) => void
}

export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export type DeleteTripError =
  'invalid_request' | 'not_authenticated' | 'trip_not_found' | 'method_not_allowed' | 'server_error'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

const fail = (status: number, error: DeleteTripError) => json(status, { error })

function bearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match?.[1] ?? null
}

async function readTripId(request: Request): Promise<string | null> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return null
  }
  if (typeof body !== 'object' || body === null || !('trip_id' in body)) return null
  const { trip_id: tripId } = body
  return typeof tripId === 'string' && UUID.test(tripId) ? tripId : null
}

export async function handleDeleteTrip(request: Request, deps: DeleteTripDeps): Promise<Response> {
  if (request.method === 'OPTIONS')
    return new Response(null, { status: 204, headers: CORS_HEADERS })
  if (request.method !== 'POST') return fail(405, 'method_not_allowed')

  const token = bearerToken(request)
  if (token === null) return fail(401, 'not_authenticated')

  let userId: string | null
  try {
    userId = await deps.getUserId(token)
  } catch (error) {
    deps.logError('get-user', error)
    return fail(500, 'server_error')
  }
  if (userId === null) return fail(401, 'not_authenticated')

  const tripId = await readTripId(request)
  if (tripId === null) return fail(400, 'invalid_request')

  try {
    const deleted = await deps.deleteTripAsUser(token, tripId)
    if (!deleted) return fail(404, 'trip_not_found')
  } catch (error) {
    deps.logError('delete-trip', error)
    return fail(500, 'server_error')
  }

  // A viagem já foi apagada: daqui em diante, erro só vai para o log.
  deps.runAfterResponse(
    deps.removeTripFiles(tripId).catch((error: unknown) => {
      deps.logError('remove-trip-files', error)
    }),
  )
  return json(200, { deleted: true })
}
