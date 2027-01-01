import { createHmac, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { env } from '../../env.js'
import { whatsAppProblem } from '../../lib/whatsapp.js'

type Status = { id?: string; status?: string; errors?: { code?: number }[] }
type Message = { from?: string; text?: { body?: string }; button?: { text?: string } }
type Event = { entry?: { changes?: { field?: string; value?: { metadata?: { phone_number_id?: string }; statuses?: Status[]; messages?: Message[] } }[] }[] }

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Reports come late, twice and out of order, so a message only ever moves up this list. */
const ORDER = ['accepted', 'sent', 'delivered', 'read']
const STOP = /^\s*(stop|unsubscribe)\s*[.!]*\s*$/i
const START = /^\s*start\s*[.!]*\s*$/i

/** Meta tells us here what became of each WhatsApp message, and passes on replies. */
export async function whatsAppWebhook(app: FastifyInstance) {
  app.get('/webhooks/whatsapp', { config: { public: true } }, async (request, reply) => {
    const q = request.query as Record<string, string | undefined>
    const expected = env().WHATSAPP_VERIFY_TOKEN
    if (!expected || q['hub.mode'] !== 'subscribe' || !same(String(q['hub.verify_token'] ?? ''), expected)) {
      reply.code(403)
      return { error: { code: 'forbidden', message: 'Not accepted.' } }
    }
    reply.type('text/plain')
    return String(q['hub.challenge'] ?? '')
  })

  await app.register(async (hook) => {
    hook.removeContentTypeParser('application/json')
    hook.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_request, body, done) => done(null, body))

    hook.post('/webhooks/whatsapp', { config: { public: true } }, async (request, reply) => {
      const secret = env().WHATSAPP_APP_SECRET
      const signature = request.headers['x-hub-signature-256']
      if (!secret || typeof signature !== 'string' || !Buffer.isBuffer(request.body) ||
          !same(signature, `sha256=${createHmac('sha256', secret).update(request.body).digest('hex')}`)) {
        reply.code(400)
        return { error: { code: 'bad_signature', message: 'Not accepted.' } }
      }
      const event = JSON.parse(request.body.toString('utf8')) as Event
      const changes = (event.entry ?? []).flatMap((e) => e.changes ?? []).map((c) => c.value)
        // BlackPrism's account can hold other numbers; those are not ours.
        .filter((v) => v && (!v.metadata?.phone_number_id || v.metadata.phone_number_id === env().WHATSAPP_PHONE_NUMBER_ID || !env().WHATSAPP_PHONE_NUMBER_ID))

      const reports = new Map<string, { id: string; status: string; rank: number; problem: string | null }>()
      for (const s of changes.flatMap((v) => v!.statuses ?? [])) {
        const failed = s.status === 'failed'
        const rank = ORDER.indexOf(s.status ?? '')
        if (!s.id || (!failed && rank < 0)) continue
        const seen = reports.get(s.id)
        if (!seen || (!failed && rank > seen.rank)) {
          reports.set(s.id, { id: s.id, status: s.status!, rank, problem: failed ? whatsAppProblem(s.errors?.[0]?.code) : null })
        }
      }
      const wishes = changes.flatMap((v) => v!.messages ?? []).flatMap((m) => {
        const text = m.text?.body ?? m.button?.text ?? ''
        return m.from && (STOP.test(text) || START.test(text)) ? [{ phone: `+${m.from}`, on: START.test(text) }] : []
      })
      if (!reports.size && !wishes.length) return { ok: true }

      await request.tx(async (tx) => {
        if (reports.size) {
          await tx`
            update alert a
               set whatsapp_status = r.status, problem = r.problem,
                   outcome = case when r.status = 'failed' then 'failed' else 'whatsapp' end
              from jsonb_to_recordset(${tx.json([...reports.values()])}) as r(id text, status text, rank int, problem text)
             where a.whatsapp_id = r.id
               and case when r.status = 'failed' then a.whatsapp_status in ('accepted', 'sent')
                        else r.rank > coalesce(array_position(${ORDER}::text[], a.whatsapp_status) - 1, 0) end
          `
        }
        for (const wish of wishes) await tx`update guardian set whatsapp_alerts = ${wish.on} where phone = ${wish.phone}`
      })
      return { ok: true }
    })
  })
}
