import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { env } from '../../env.js'
import { whatsappEnabled } from '../../lib/whatsapp.js'
import { sendWaitingAlerts } from './alerts.js'
import { alertOfficeRoutes } from './office.js'
import { whatsAppWebhook } from './whatsapp-webhook.js'

export async function alertRoutes(app: FastifyInstance) {
  /** PUT /devices — this phone wants alerts, in this language. Sent on every start. */
  app.put('/devices', async (request) => {
    const principal = request.requirePrincipal()
    const body = z
      .object({
        token: z.string().min(10).max(4096),
        platform: z.enum(['android', 'ios']),
        locale: z.enum(['en', 'bn', 'hi', 'ne']).default('en'),
      })
      .parse(request.body)
    return request.tx(async (tx) => {
      // A phone belongs to whoever is signed in on it now.
      await tx`
        insert into device (tenant_id, user_id, session_id, token, platform, locale)
        values (app_current_tenant(), ${principal.user.userId}, ${principal.sessionId}, ${body.token}, ${body.platform}, ${body.locale})
        on conflict (token) do update
          set user_id = excluded.user_id, session_id = excluded.session_id,
              platform = excluded.platform, locale = excluded.locale, updated_at = now()
      `
      // Firebase replaces tokens now and then; one sign-in is one phone.
      await tx`delete from device where session_id = ${principal.sessionId} and token <> ${body.token}`
      return { alerts: env().PUSH_DRIVER !== 'off' }
    })
  })

  app.delete('/devices', async (request) => {
    const principal = request.requirePrincipal()
    return request.tx(async (tx) => {
      await tx`delete from device where session_id = ${principal.sessionId}`
      return { ok: true }
    })
  })

  await alertOfficeRoutes(app)
  await whatsAppWebhook(app)

  if (env().PUSH_DRIVER === 'off' && !whatsappEnabled()) return

  let tenantId: string | null = null
  let running: Promise<unknown> | null = null
  const drain = () => {
    if (!tenantId || running) return
    running = sendWaitingAlerts(tenantId)
      .catch((err: unknown) => app.log.error({ err }, 'sending alerts failed'))
      .finally(() => (running = null))
  }
  // After any change, in case it queued something; the timer covers retries.
  app.addHook('onResponse', async (request) => {
    tenantId = request.tenantId
    if (env().NODE_ENV !== 'test' && request.method !== 'GET') drain()
  })
  if (env().NODE_ENV !== 'test') {
    const timer = setInterval(drain, 30_000)
    timer.unref()
    app.addHook('onClose', async () => {
      clearInterval(timer)
      await running
    })
  }
}
