import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { withContext, withoutContext } from '../db/context.js'
import type { Tx } from '../db/client.js'
import { loadPrincipal, type SessionUser } from '../auth/session.js'
import { clearSessionCookie, setSessionCookie } from '../auth/cookie.js'
import type { AccessScope } from '../rbac/scope.js'
import { MFA_REQUIRED_ROLES, type Permission, type RoleKey } from '../rbac/permissions.js'
import { env } from '../env.js'
import { forbidden, unauthorized, AppError } from '../lib/errors.js'

export type Principal = {
  user: SessionUser
  sessionId: string
  roles: RoleKey[]
  permissions: Set<Permission>
  scope: AccessScope
}

declare module 'fastify' {
  interface FastifyRequest {
    tenantId: string
    principal: Principal | null
    /** Runs `fn` in a transaction carrying this request's tenant/user context. */
    tx: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>
    requirePrincipal: () => Principal
    require: (permission: Permission) => Principal
  }
}

/**
 * Browsers send the httpOnly cookie; the mobile app sends the same token as a
 * bearer header because it has no cookie jar.
 */
export const sessionToken = (request: FastifyRequest): string | undefined =>
  request.cookies?.[env().SESSION_COOKIE_NAME] ?? request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{20,})$/)?.[1]

/** Resolved once at boot; single-tenant today, subdomain-derived later. */
let cachedTenantId: string | null = null

async function resolveTenantId(): Promise<string> {
  if (cachedTenantId) return cachedTenantId
  const slug = env().TENANT_SLUG
  const rows = await withoutContext(
    (tx) => tx<{ id: string }[]>`select id from tenant where slug = ${slug} and status = 'active'`,
  )
  const row = rows[0]
  if (!row) throw new Error(`No active tenant with slug "${slug}". Run: npm run bootstrap`)
  cachedTenantId = row.id
  return cachedTenantId
}

export const contextPlugin = fp(async (app: FastifyInstance) => {
  // Fastify wants every request property declared up front so it can shape
  // the request object once. Function decorators get a throwing placeholder
  // rather than null: if one is ever called before the onRequest hook has
  // replaced it, that is a wiring bug and should say so loudly.
  const notReady = (): never => {
    throw new Error('Request context is not initialised yet.')
  }

  app.decorateRequest('tenantId', '')
  app.decorateRequest('principal', null)
  app.decorateRequest('tx', notReady)
  app.decorateRequest('requirePrincipal', notReady)
  app.decorateRequest('require', notReady)

  app.addHook('onRequest', async (request: FastifyRequest) => {
    request.tenantId = await resolveTenantId()

    request.tx = <T>(fn: (tx: Tx) => Promise<T>) =>
      withContext({ tenantId: request.tenantId, userId: request.principal?.user.userId ?? null }, fn)

    request.requirePrincipal = () => {
      if (!request.principal) throw unauthorized()
      return request.principal
    }

    request.require = (permission: Permission) => {
      const principal = request.requirePrincipal()
      if (!principal.permissions.has(permission)) {
        throw forbidden(`This action requires the "${permission}" permission.`)
      }
      return principal
    }
  })

  /**
   * Authenticate before every handler. Routes opt out with
   * `config: { public: true }` — an allowlist, so a new route is protected by
   * default rather than accidentally open.
   */
  app.addHook('preHandler', async (request: FastifyRequest, reply: FastifyReply) => {
    if ((request.routeOptions.config as { public?: boolean } | undefined)?.public) return

    const token = sessionToken(request)
    if (!token) throw unauthorized()

    // Under this school's policies, so a session minted for another school is
    // not found.
    const resolved = await withContext({ tenantId: request.tenantId, userId: null }, (tx) => loadPrincipal(tx, token))
    if (!resolved) {
      clearSessionCookie(reply)
      throw unauthorized('Your session has expired. Please sign in again.')
    }

    // The browser drops the cookie at its own expiry, so a session extended in
    // the database must be extended in the browser too.
    if (resolved.user.renewedUntil) setSessionCookie(reply, token, resolved.user.renewedUntil)

    request.principal = { ...resolved, permissions: new Set(resolved.permissions) }

    /**
     * A user under a forced password change is authenticated but may do
     * nothing except change it or sign out. This is what makes the
     * `must_change_password` default of true actually mean something.
     */
    const path = request.url.split('?')[0]!
    const allowedWhileLocked = ['/auth/change-password', '/auth/logout', '/auth/logout-all', '/auth/me']
    if (resolved.user.mustChangePassword && !allowedWhileLocked.includes(path)) {
      throw new AppError(
        403,
        'password_change_required',
        'You must set a new password before continuing.',
      )
    }

    /**
     * Super admin and admin can open every child's record, so a stolen
     * phone or password alone must not be enough. Until two-factor is on
     * they may only set it up, look at their own account, or sign out.
     */
    const allowedBeforeMfa = ['/auth/me', '/auth/logout', '/auth/logout-all', '/auth/mfa/begin', '/auth/mfa/confirm']
    if (
      env().MFA_ENFORCEMENT === 'on' &&
      !resolved.user.mfaEnabled &&
      resolved.roles.some((r) => MFA_REQUIRED_ROLES.includes(r)) &&
      !allowedBeforeMfa.includes(path)
    ) {
      throw new AppError(
        403,
        'mfa_enrolment_required',
        'Turn on two-step sign-in on the Security page before continuing.',
      )
    }
  })
})
