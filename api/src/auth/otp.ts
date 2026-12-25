import type { FastifyInstance } from 'fastify'
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { env } from '../env.js'
import { withContext } from '../db/context.js'
import type { Tx } from '../db/client.js'
import { createSession } from './session.js'
import { setSessionCookie } from './cookie.js'
import { verifyCode } from './totp.js'
import { writeAudit } from '../lib/audit.js'
import { lastTen, normalizeIndianMobile } from '../lib/phone.js'
import { sendLoginCode, whatsappEnabled } from '../lib/whatsapp.js'
import { AppError, badRequest, tooManyRequests } from '../lib/errors.js'
import { MFA_REQUIRED_ROLES, type RoleKey } from '../rbac/permissions.js'

/**
 * Sign in with a WhatsApp number: every role, web and app.
 *
 * Who a number belongs to, in order:
 *   1. a staff or admin account with that phone (app_user.phone);
 *   2. a parent on a student's record (guardian.phone / alt_phone) — their
 *      account is created on first sign-in and linked to the guardian.
 *
 * The request step answers the same way whether or not the number is known,
 * so it cannot be used to find out who studies at the school. Accounts with
 * two-factor on still need their authenticator code: WhatsApp replaces the
 * password, not the second factor.
 */

const GENERIC_SENT = 'If this number is registered with the school, a code is on its way on WhatsApp.'
const BAD_CODE = 'That code is wrong or has expired. Request a new one.'
const MAX_ATTEMPTS = 5
const RESEND_COOLDOWN_MS = 30_000

const phoneField = z
  .string()
  .max(20)
  .transform((v, ctx) => {
    const n = normalizeIndianMobile(v)
    if (!n) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a 10-digit mobile number.' })
    return n ?? ''
  })

const requestSchema = z.object({ phone: phoneField })
const verifySchema = z.object({
  phone: phoneField,
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
  totp: z.string().max(20).optional(),
  // The mobile app cannot hold an httpOnly cookie; it gets the token in the
  // body and sends it back as a bearer header.
  client: z.enum(['web', 'app']).default('web'),
})

function hashCode(tenantId: string, phone: string, code: string): string {
  return createHash('sha256').update(`${tenantId}:${phone}:${code}`).digest('hex')
}

type Account = { userId: string | null; guardianId: string | null; displayName: string }

async function findAccount(tx: Tx, phone: string): Promise<Account | null> {
  const [user] = await tx<{ id: string; display_name: string }[]>`
    select id, display_name from app_user where phone = ${phone} and deleted_at is null limit 1
  `
  const [guardian] = await tx<{ id: string; user_id: string | null; name: string }[]>`
    select id, user_id, trim(first_name || ' ' || coalesce(last_name, '')) as name
      from guardian
     where deleted_at is null
       and (right(regexp_replace(phone, '\\D', '', 'g'), 10) = ${lastTen(phone)}
            or right(regexp_replace(coalesce(alt_phone, ''), '\\D', '', 'g'), 10) = ${lastTen(phone)})
     order by user_id nulls last
     limit 1
  `
  if (user) return { userId: user.id, guardianId: guardian?.id ?? null, displayName: user.display_name }
  if (guardian) return { userId: guardian.user_id, guardianId: guardian.id, displayName: guardian.name }
  return null
}

async function rolesOf(tx: Tx, userId: string): Promise<RoleKey[]> {
  const rows = await tx<{ key: RoleKey }[]>`
    select r.key from user_role ur join role r on r.id = ur.role_id where ur.user_id = ${userId}
  `
  return rows.map((r) => r.key)
}

/** First sign-in of a parent: make their account and link it to the guardian. */
async function ensureGuardianAccount(tx: Tx, tenantId: string, phone: string, account: Account): Promise<string> {
  let userId = account.userId
  if (!userId) {
    const [created] = await tx<{ id: string }[]>`
      insert into app_user (tenant_id, phone, password_hash, display_name, must_change_password)
      values (${tenantId}, ${phone}, '!unset', ${account.displayName || 'Parent'}, false)
      returning id
    `
    userId = created!.id
  }
  if (account.guardianId) {
    await tx`update guardian set user_id = ${userId} where id = ${account.guardianId} and user_id is null`
    await tx`
      insert into user_role (user_id, role_id)
      select ${userId}, id from role where tenant_id = ${tenantId} and key = 'guardian'
      on conflict do nothing
    `
  }
  return userId
}

export async function otpRoutes(app: FastifyInstance) {
  app.post('/auth/otp/request', { config: { public: true } }, async (request) => {
    if (!whatsappEnabled()) {
      throw new AppError(503, 'whatsapp_off', 'WhatsApp sign-in is not switched on yet. Use email and password.')
    }
    const parsed = requestSchema.safeParse(request.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? 'Enter a 10-digit mobile number.')
    const { phone } = parsed.data

    const code = await withContext({ tenantId: request.tenantId, userId: null }, async (tx) => {
      const account = await findAccount(tx, phone)
      if (!account) return null

      const recent = await tx<{ created_at: Date }[]>`
        select created_at from login_code
         where phone = ${phone} and created_at > now() - interval '1 hour'
         order by created_at desc
      `
      if (recent.length >= env().LOGIN_CODE_MAX_PER_HOUR) {
        throw tooManyRequests('Too many codes requested. Try again in an hour.')
      }
      if (recent[0] && Date.now() - recent[0].created_at.getTime() < RESEND_COOLDOWN_MS) {
        throw tooManyRequests('Wait 30 seconds before asking for another code.')
      }

      // A new code retires any earlier one still waiting.
      await tx`update login_code set consumed_at = now() where phone = ${phone} and consumed_at is null`
      const fresh = String(randomInt(0, 1_000_000)).padStart(6, '0')
      await tx`
        insert into login_code (tenant_id, phone, code_hash, expires_at, ip)
        values (${request.tenantId}, ${phone}, ${hashCode(request.tenantId, phone, fresh)},
                ${new Date(Date.now() + env().LOGIN_CODE_TTL_MINUTES * 60_000)}, ${request.ip})
      `
      await writeAudit(tx, {
        action: 'login_code_sent',
        entityType: 'app_user',
        entityId: account.userId,
        detail: { channel: 'whatsapp', phoneEnding: phone.slice(-4) },
        ip: request.ip,
        userAgent: request.headers['user-agent'] ?? null,
        requestId: request.id,
      })
      return fresh
    })

    if (code) {
      const sent = await sendLoginCode({ to: phone, code })
      if (!sent.delivered) {
        request.log.error({ err: sent.error, phoneEnding: phone.slice(-4) }, 'whatsapp code delivery failed')
        throw new AppError(502, 'whatsapp_failed', 'We could not send the code on WhatsApp. Try again shortly.')
      }
    }
    return { ok: true, message: GENERIC_SENT }
  })

  app.post('/auth/otp/verify', { config: { public: true } }, async (request, reply) => {
    const parsed = verifySchema.safeParse(request.body)
    if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? BAD_CODE)
    const { phone, code, totp, client } = parsed.data
    const ip = request.ip
    const userAgent = request.headers['user-agent'] ?? null

    const result = await withContext({ tenantId: request.tenantId, userId: null }, async (tx) => {
      const [row] = await tx<{ id: string; code_hash: string; attempts: number }[]>`
        select id, code_hash, attempts from login_code
         where phone = ${phone} and consumed_at is null and expires_at > now()
         order by created_at desc limit 1
         for update
      `
      const expected = row ? Buffer.from(row.code_hash, 'hex') : null
      const given = Buffer.from(hashCode(request.tenantId, phone, code), 'hex')
      const match = expected !== null && timingSafeEqual(expected, given)

      if (!row || !match) {
        if (row) {
          const attempts = row.attempts + 1
          await tx`
            update login_code set attempts = ${attempts},
                   consumed_at = ${attempts >= MAX_ATTEMPTS ? new Date() : null}
             where id = ${row.id}
          `
        }
        await writeAudit(tx, {
          action: 'login_failed',
          entityType: 'app_user',
          detail: { reason: row ? 'bad_code' : 'no_live_code', channel: 'whatsapp', phoneEnding: phone.slice(-4) },
          ip,
          userAgent,
          requestId: request.id,
        })
        return { ok: false as const }
      }

      const account = await findAccount(tx, phone)
      if (!account) return { ok: false as const }
      const userId = await ensureGuardianAccount(tx, request.tenantId, phone, account)
      await tx`select set_config('app.user_id', ${userId}, true)`

      const [user] = await tx<
        { status: string; display_name: string; mfa_enabled: boolean; mfa_secret: string | null; mfa_recovery_codes: string[] | null; locked_until: Date | null }[]
      >`select status, display_name, mfa_enabled, mfa_secret, mfa_recovery_codes, locked_until from app_user where id = ${userId}`
      if (!user || user.status !== 'active' || (user.locked_until && user.locked_until.getTime() > Date.now())) {
        return { ok: false as const }
      }

      if (user.mfa_enabled) {
        // Keep the code alive for the second step: the person still holds it.
        if (!totp) return { ok: false as const, mfaRequired: true }
        const secretOk = user.mfa_secret ? verifyCode(user.mfa_secret, totp) : false
        const recovery = user.mfa_recovery_codes ?? []
        const recoveryIndex = recovery.indexOf(totp.toUpperCase())
        if (!secretOk && recoveryIndex === -1) {
          // Wrong second factors spend the same five tries as wrong codes, or
          // whoever holds the phone could guess at the authenticator freely.
          const attempts = row.attempts + 1
          await tx`
            update login_code set attempts = ${attempts},
                   consumed_at = ${attempts >= MAX_ATTEMPTS ? new Date() : null}
             where id = ${row.id}
          `
          await writeAudit(tx, { action: 'mfa_failed', entityType: 'app_user', entityId: userId, actorUserId: userId, ip, userAgent, requestId: request.id })
          return { ok: false as const, mfaRequired: true }
        }
        if (!secretOk) {
          // Recovery codes are single use.
          const remaining = recovery.filter((_, i) => i !== recoveryIndex)
          await tx`update app_user set mfa_recovery_codes = ${remaining} where id = ${userId}`
        }
      }

      await tx`update login_code set consumed_at = now() where id = ${row.id}`
      const roles = await rolesOf(tx, userId)
      const session = await createSession(tx, { userId, tenantId: request.tenantId, ip, userAgent })
      // A temporary password the administrator handed over is void once its
      // owner proves the phone: nobody but them should hold a way in.
      await tx`
        update app_user
           set failed_login_count = 0, last_login_at = now(), last_login_ip = ${ip},
               password_hash = case when must_change_password then '!unset' else password_hash end,
               must_change_password = false
         where id = ${userId}
      `
      await writeAudit(tx, {
        action: 'login',
        entityType: 'app_user',
        entityId: userId,
        actorUserId: userId,
        actorLabel: user.display_name,
        detail: { channel: 'whatsapp', mfa: user.mfa_enabled },
        ip,
        userAgent,
        requestId: request.id,
      })
      return {
        ok: true as const,
        session,
        user: { id: userId, displayName: user.display_name, roles },
        mfaEnrolmentRequired: roles.some((r) => MFA_REQUIRED_ROLES.includes(r)) && !user.mfa_enabled,
      }
    })

    if (!result.ok) {
      if (result.mfaRequired) throw new AppError(401, 'mfa_required', 'Enter the code from your authenticator app.')
      throw new AppError(401, 'invalid_code', BAD_CODE)
    }

    setSessionCookie(reply, result.session.token, result.session.expiresAt)
    return {
      user: result.user,
      mfaEnrolmentRequired: result.mfaEnrolmentRequired,
      ...(client === 'app' ? { token: result.session.token, expiresAt: result.session.expiresAt } : {}),
    }
  })
}
