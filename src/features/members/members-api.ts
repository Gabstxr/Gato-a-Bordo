import { assertComplete } from '@/lib/incomplete-data'
import { reportError } from '@/lib/report-error'
import { failureReasonFromStatus, type FailureReason } from '@/lib/request-failure'
import type { TripbookClient } from '@/lib/supabase'
import type { Database } from '@/types/database'

import { parseActionError, type ActionErrorKey } from './action-errors'
import { parseInviteError, type InviteErrorKey } from './invite-errors'
import type { AssignableRole, MemberRole } from './roles'

type Tables = Database['public']['Tables']

/** Só o papel pode ser alterado em `trip_members` pelo cliente. */
export type MemberRoleUpdate = Pick<Tables['trip_members']['Update'], 'role'>
/** A única escrita permitida em `trip_invites` é a revogação. */
export type InviteRevokeUpdate = Pick<Tables['trip_invites']['Update'], 'revoked_at'>

/**
 * Colunas legíveis de `trip_invites`, sempre listadas. `token_hash` é negado por GRANT:
 * nunca use `select('*')` nem `select()` sem lista nessa tabela.
 */
export const INVITE_LIST_COLUMNS =
  'id, trip_id, role, created_at, expires_at, accepted_at, revoked_at'

export interface Member {
  userId: string
  role: MemberRole
  /** ISO 8601 */
  joinedAt: string
  displayName: string
}

export interface PendingInvite {
  id: string
  role: AssignableRole
  /** ISO 8601 */
  createdAt: string
  /** ISO 8601 */
  expiresAt: string
}

export type InviteStatus = 'valid' | 'expired' | 'revoked' | 'used'

export interface InvitePreview {
  status: InviteStatus
  role: MemberRole
  alreadyMember: boolean
  /** Ausente quando o convite não é mais válido e o usuário ainda não é membro. */
  trip: {
    id: string
    title: string
    destination: string
    startDate: string
    endDate: string
  } | null
  invitedByName: string | null
}

export type ActionResult = { ok: true } | { ok: false; reason: FailureReason; code: ActionErrorKey }

export type CreateInviteResult =
  | { ok: true; inviteId: string; token: string; expiresAt: string }
  | { ok: false; reason: FailureReason; code: InviteErrorKey }

export type PreviewInviteResult =
  { ok: true; invite: InvitePreview | null } | { ok: false; reason: FailureReason }

export type AcceptInviteResult =
  { ok: true; tripId: string } | { ok: false; reason: FailureReason; code: InviteErrorKey }

const FALLBACK_NAME = 'Pessoa sem nome'
const ROLE_ORDER: Record<MemberRole, number> = { owner: 0, editor: 1, viewer: 2 }

export function byRoleThenJoined(
  a: Pick<Member, 'role' | 'joinedAt' | 'userId'>,
  b: Pick<Member, 'role' | 'joinedAt' | 'userId'>,
): number {
  return (
    ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
    a.joinedAt.localeCompare(b.joinedAt) ||
    a.userId.localeCompare(b.userId)
  )
}

/** Nome exibido de um perfil, com reserva quando ele não existe ou está em branco. */
export function resolveDisplayName(profile: { display_name: string } | null): string {
  return profile?.display_name.trim() || FALLBACK_NAME
}

/** Membros da viagem com o nome do perfil (a RLS libera os perfis de co-membros). */
export async function fetchMembers(client: TripbookClient, tripId: string): Promise<Member[]> {
  const { data, error, count } = await client
    .from('trip_members')
    .select('user_id, role, joined_at, profiles(display_name)', { count: 'exact' })
    .eq('trip_id', tripId)
  if (error) throw new Error('Falha ao buscar as pessoas da viagem', { cause: error })
  assertComplete({ data, count }, 'as pessoas da viagem')
  return data
    .map((row): Member => ({
      userId: row.user_id,
      role: row.role,
      joinedAt: row.joined_at,
      displayName: resolveDisplayName(row.profiles),
    }))
    .sort(byRoleThenJoined)
}

/** Papel do usuário na lista de membros, ou `null` se ele não estiver nela. */
export function findMemberRole(members: readonly Member[], userId: string): MemberRole | null {
  return members.find((member) => member.userId === userId)?.role ?? null
}

/** Convite pendente: não aceito, não revogado e ainda dentro da validade. */
export function isPendingInvite(
  invite: { acceptedAt: string | null; revokedAt: string | null; expiresAt: string },
  now: Date,
): boolean {
  return (
    invite.acceptedAt === null &&
    invite.revokedAt === null &&
    new Date(invite.expiresAt).getTime() > now.getTime()
  )
}

/** Convites pendentes da viagem (só o owner enxerga), do mais recente ao mais antigo. */
export async function fetchPendingInvites(
  client: TripbookClient,
  tripId: string,
  now: Date = new Date(),
): Promise<PendingInvite[]> {
  const { data, error } = await client
    .from('trip_invites')
    .select(INVITE_LIST_COLUMNS)
    .eq('trip_id', tripId)
    .is('accepted_at', null)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
  if (error) throw new Error('Falha ao buscar os convites', { cause: error })
  return data
    .filter((row) =>
      isPendingInvite(
        { acceptedAt: row.accepted_at, revokedAt: row.revoked_at, expiresAt: row.expires_at },
        now,
      ),
    )
    .flatMap((row) =>
      row.role === 'owner'
        ? []
        : [{ id: row.id, role: row.role, createdAt: row.created_at, expiresAt: row.expires_at }],
    )
}

/** Executa uma escrita que devolve `count` e a classifica em sucesso, rede ou servidor. */
async function runWrite(
  context: string,
  write: () => PromiseLike<{
    error: { message?: string | undefined; code?: string | undefined } | null
    status: number
    count: number | null
  }>,
  selfAction = false,
): Promise<ActionResult> {
  try {
    const { error, status, count } = await write()
    if (error) {
      reportError(error, context)
      return {
        ok: false,
        reason: failureReasonFromStatus(status),
        code: parseActionError(error, selfAction),
      }
    }
    // A RLS não gera erro quando filtra tudo: 0 linhas afetadas = a alteração não aconteceu.
    if (count === 0) {
      reportError(new Error('Nenhuma linha afetada'), context)
      return { ok: false, reason: 'server', code: 'unknown' }
    }
    return { ok: true }
  } catch (error) {
    reportError(error, context)
    return { ok: false, reason: 'network', code: 'unknown' }
  }
}

/** Owner: muda o papel de um não-owner (editor <-> leitor). */
export function changeMemberRole(
  client: TripbookClient,
  tripId: string,
  userId: string,
  role: AssignableRole,
): Promise<ActionResult> {
  const update: MemberRoleUpdate = { role }
  return runWrite('members:change-role', () =>
    client
      .from('trip_members')
      .update(update, { count: 'exact' })
      .eq('trip_id', tripId)
      .eq('user_id', userId),
  )
}

/** Owner: remove um não-owner da viagem. */
export function removeMember(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<ActionResult> {
  return runWrite('members:remove', () =>
    client
      .from('trip_members')
      .delete({ count: 'exact' })
      .eq('trip_id', tripId)
      .eq('user_id', userId),
  )
}

/** Editor/leitor: sai da viagem (apaga a própria linha). */
export function leaveTrip(
  client: TripbookClient,
  tripId: string,
  userId: string,
): Promise<ActionResult> {
  return runWrite(
    'members:leave',
    () =>
      client
        .from('trip_members')
        .delete({ count: 'exact' })
        .eq('trip_id', tripId)
        .eq('user_id', userId),
    true,
  )
}

/** Owner: revoga um convite pendente. O servidor fixa o horário da revogação. */
export function revokeInvite(client: TripbookClient, inviteId: string): Promise<ActionResult> {
  const update: InviteRevokeUpdate = { revoked_at: new Date().toISOString() }
  return runWrite('members:revoke-invite', () =>
    client.from('trip_invites').update(update, { count: 'exact' }).eq('id', inviteId),
  )
}

/**
 * Owner: cria um convite. O token em texto puro só existe nesta resposta: não o registre,
 * não o guarde e não o envie a `reportError`.
 */
export async function createInvite(
  client: TripbookClient,
  tripId: string,
  role: AssignableRole,
): Promise<CreateInviteResult> {
  try {
    // Sempre POST (padrão do rpc): o token nunca vai para uma query string.
    const { data, error, status } = await client.rpc('create_trip_invite', {
      p_trip_id: tripId,
      p_role: role,
    })
    if (error) {
      reportError(error, 'members:create-invite')
      return { ok: false, reason: failureReasonFromStatus(status), code: parseInviteError(error) }
    }
    const row = data[0]
    if (!row) {
      reportError(new Error('Resposta vazia'), 'members:create-invite')
      return { ok: false, reason: 'server', code: 'unknown' }
    }
    return { ok: true, inviteId: row.invite_id, token: row.token, expiresAt: row.expires_at }
  } catch (error) {
    reportError(error, 'members:create-invite')
    return { ok: false, reason: 'network', code: 'unknown' }
  }
}

function parseInviteStatus(value: string): InviteStatus | null {
  switch (value) {
    case 'valid':
    case 'expired':
    case 'revoked':
    case 'used':
      return value
    default:
      return null
  }
}

/** Texto seguro para log: o token nunca aparece. */
function describeWithoutToken(error: unknown, token: string): string {
  const message =
    typeof error === 'object' && error !== null && 'message' in error ? error.message : error
  return String(message).split(token).join('[token]')
}

/** Prévia do convite pelo token. Token inexistente: `invite: null`. */
export async function previewInvite(
  client: TripbookClient,
  token: string,
): Promise<PreviewInviteResult> {
  try {
    const { data, error, status } = await client.rpc('get_trip_invite', { p_token: token })
    if (error) {
      reportError(describeWithoutToken(error, token), 'members:preview-invite')
      return { ok: false, reason: failureReasonFromStatus(status) }
    }
    const row = data[0]
    if (!row) return { ok: true, invite: null }
    const inviteStatus = parseInviteStatus(row.status)
    if (!inviteStatus) {
      reportError(new Error('Status de convite desconhecido'), 'members:preview-invite')
      return { ok: false, reason: 'server' }
    }
    const tripId = row.trip_id
    const title = row.trip_title
    const destination = row.trip_destination
    const startDate = row.start_date
    const endDate = row.end_date
    return {
      ok: true,
      invite: {
        status: inviteStatus,
        role: row.role,
        alreadyMember: row.already_member,
        trip:
          tripId !== null &&
          title !== null &&
          destination !== null &&
          startDate !== null &&
          endDate !== null
            ? { id: tripId, title, destination, startDate, endDate }
            : null,
        invitedByName: row.invited_by_name,
      },
    }
  } catch (error) {
    reportError(describeWithoutToken(error, token), 'members:preview-invite')
    return { ok: false, reason: 'network' }
  }
}

/** Aceita o convite: o usuário vira membro e o convite é consumido. */
export async function acceptInvite(
  client: TripbookClient,
  token: string,
): Promise<AcceptInviteResult> {
  try {
    const { data, error, status } = await client.rpc('accept_trip_invite', { p_token: token })
    if (error) {
      reportError(describeWithoutToken(error, token), 'members:accept-invite')
      return { ok: false, reason: failureReasonFromStatus(status), code: parseInviteError(error) }
    }
    return { ok: true, tripId: data }
  } catch (error) {
    reportError(describeWithoutToken(error, token), 'members:accept-invite')
    return { ok: false, reason: 'network', code: 'unknown' }
  }
}
