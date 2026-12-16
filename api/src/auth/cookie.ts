import type { FastifyReply } from 'fastify'
import { env } from '../env.js'

/**
 * One place for the session cookie's attributes. Setting and clearing must use
 * the same domain and path, or the browser treats them as different cookies
 * and a "cleared" cookie lingers.
 */
function baseOptions() {
  return {
    httpOnly: true,
    secure: env().COOKIE_SECURE,
    sameSite: 'lax' as const,
    path: '/',
    ...(env().COOKIE_DOMAIN ? { domain: env().COOKIE_DOMAIN } : {}),
  }
}

export function setSessionCookie(reply: FastifyReply, token: string, expires: Date): void {
  reply.setCookie(env().SESSION_COOKIE_NAME, token, { ...baseOptions(), expires })
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(env().SESSION_COOKIE_NAME, baseOptions())
}
