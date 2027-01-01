import { createHash, randomBytes } from 'node:crypto'
import type { Tx } from '../db/client.js'
import { env } from '../env.js'
import type { Permission, RoleKey } from '../rbac/permissions.js'
import { accessScope, scopeColumns, type AccessScope, type ScopeColumns } from '../rbac/scope.js'

/**
 * Lucia-style opaque sessions.
 *
 * The token the browser holds is 32 random bytes. What we store is its
 * SHA-256 — so a database leak (a stolen backup, an exposed replica) yields
 * no usable sessions. There is no JWT: revocation must be immediate, and a
 * school admin disabling a compromised account cannot wait for a token to
 * expire on its own.
 *
 * Every request asks the database again, with no cache, so a disabled account
 * or a changed role takes effect on the very next request. To keep that cheap
 * it is a single query: see loadPrincipal.
 */

const HOUR_MS = 3_600_000

export type SessionUser = {
  userId: string
  tenantId: string
  displayName: string
  email: string | null
  status: string
  mustChangePassword: boolean
  mfaEnabled: boolean
  /** Set when this request extended the session; the cookie must follow. */
  renewedUntil?: Date
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export async function createSession(
  tx: Tx,
  input: { userId: string; tenantId: string; ip?: string | null; userAgent?: string | null },
): Promise<{ token: string; expiresAt: Date }> {
  const token = generateSessionToken()
  const expiresAt = new Date(Date.now() + env().SESSION_TTL_HOURS * HOUR_MS)

  await tx`
    insert into user_session (id, user_id, tenant_id, expires_at, ip, user_agent)
    values (${hashToken(token)}, ${input.userId}, ${input.tenantId}, ${expiresAt},
            ${input.ip ?? null}, ${input.userAgent ?? null})
  `

  return { token, expiresAt }
}

export type Loaded = { sessionId: string; user: SessionUser; roles: RoleKey[]; permissions: Permission[]; scope: AccessScope }

/**
 * Who is asking, and what they may do and see. Null when the session is
 * unknown, expired, or its account is gone or not active; such sessions are
 * deleted on sight rather than left for a cron job.
 */
export async function loadPrincipal(tx: Tx, token: string): Promise<Loaded | null> {
  const id = hashToken(token)

  // Sent together with the query below. At most one write per person every
  // five minutes, not one per request.
  void tx`
    update user_session set last_seen_at = now() where id = ${id} and last_seen_at < now() - interval '5 minutes'
  `.execute()

  const [row] = await tx<
    ({
      session_user: string
      expires_at: Date
      created_at: Date
      /** Null when the account was deleted. */
      id: string | null
      tenant_id: string
      display_name: string
      email: string | null
      status: string
      must_change_password: boolean
      mfa_enabled: boolean
      roles: RoleKey[]
      permissions: Permission[]
    } & ScopeColumns)[]
  >`
    select s.user_id as session_user, s.expires_at, s.created_at,
           u.id, s.tenant_id, u.display_name, u.email, u.status, u.must_change_password, u.mfa_enabled,
           held.roles,
           array(select distinct rp.permission_key
                   from user_role ur join role_permission rp on rp.role_id = ur.role_id
                  where ur.user_id = s.user_id) as permissions,
           ${scopeColumns(tx)}
      from user_session s
      left join app_user u on u.id = s.user_id and u.deleted_at is null
      cross join lateral (
        select array(select r.key from user_role ur join role r on r.id = ur.role_id where ur.user_id = s.user_id) as roles
      ) held
     where s.id = ${id}
  `
  if (!row) return null

  if (row.expires_at.getTime() <= Date.now() || !row.id) {
    await invalidateSession(tx, id)
    return null
  }
  // A disabled or locked account loses every existing session immediately,
  // not at next expiry.
  if (row.status !== 'active') {
    await invalidateAllUserSessions(tx, row.session_user)
    return null
  }

  // Sliding expiry: extend only inside the renewal window, so we are not
  // writing to this row on every single request.
  const renewWithin = env().SESSION_RENEW_WITHIN_HOURS * HOUR_MS
  // An optional hard limit from sign-in. Off by default: people stay signed
  // in until they sign out, as long as they keep using it.
  const maxDays = env().SESSION_MAX_DAYS
  const cap = maxDays ? row.created_at.getTime() + maxDays * 24 * HOUR_MS : Number.POSITIVE_INFINITY
  let renewedUntil: Date | undefined
  if (row.expires_at.getTime() - Date.now() < renewWithin && row.expires_at.getTime() < cap) {
    renewedUntil = new Date(Math.min(Date.now() + env().SESSION_TTL_HOURS * HOUR_MS, cap))
    await tx`update user_session set expires_at = ${renewedUntil} where id = ${id}`
  }

  return {
    sessionId: id,
    user: {
      userId: row.id,
      tenantId: row.tenant_id,
      displayName: row.display_name,
      email: row.email,
      status: row.status,
      mustChangePassword: row.must_change_password,
      mfaEnabled: row.mfa_enabled,
      renewedUntil,
    },
    roles: row.roles,
    permissions: row.permissions,
    scope: accessScope(row.roles, row),
  }
}

export async function invalidateSession(tx: Tx, sessionId: string): Promise<void> {
  await tx`delete from user_session where id = ${sessionId}`
}

/** Used on password change and on admin-forced sign-out. */
export async function invalidateAllUserSessions(tx: Tx, userId: string): Promise<void> {
  await tx`delete from user_session where user_id = ${userId}`
}
