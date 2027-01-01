import type { Tx } from '../../db/client.js'
import { withContext } from '../../db/context.js'
import { env } from '../../env.js'
import { sendPush } from '../../lib/fcm.js'
import { renderAlert, type AlertKind, type Locale } from './messages.js'

type Params = Record<string, string>

/** An alert this late would only confuse: "absent today" read tomorrow. */
const EXPIRES_HOURS = 12
const MAX_ATTEMPTS = 5

const on = () => env().PUSH_DRIVER !== 'off'

/**
 * Queues one alert per person. The same key never alerts a person twice.
 * Call inside the transaction that makes the event true; sending follows.
 */
export async function alertUsers(
  tx: Tx,
  userIds: string[],
  kind: AlertKind,
  params: Params,
  key: string,
  sendAfter: Date = new Date(),
): Promise<number> {
  if (!on() || !userIds.length) return 0
  const rows = await tx`
    insert into alert (tenant_id, user_id, kind, params, dedupe_key, send_after)
    select app_current_tenant(), u.id, ${kind}, ${tx.json(params)}, ${key}, ${sendAfter}
      from app_user u where u.id in ${tx([...new Set(userIds)])} and u.status = 'active'
    on conflict (user_id, dedupe_key) do nothing
    returning 1
  `
  return rows.length
}

/** Queues an alert to the parents of each child, naming that child. */
export async function alertFamilies(
  tx: Tx,
  enrolmentIds: string[],
  kind: AlertKind,
  params: Params,
  key: string,
  sendAfter: Date = new Date(),
): Promise<number> {
  if (!on() || !enrolmentIds.length) return 0
  const rows = await tx`
    insert into alert (tenant_id, user_id, kind, params, dedupe_key, send_after)
    select distinct on (g.user_id, e.id) app_current_tenant(), g.user_id, ${kind},
           ${tx.json(params)}::jsonb || jsonb_build_object('child', st.first_name, 'studentId', st.id),
           ${key} || ':' || e.id, ${sendAfter}
      from enrolment e
      join student st on st.id = e.student_id and st.deleted_at is null
      join student_guardian sg on sg.student_id = st.id
      join guardian g on g.id = sg.guardian_id and g.deleted_at is null
      join app_user u on u.id = g.user_id and u.status = 'active'
     where e.id in ${tx([...new Set(enrolmentIds)])}
    on conflict (user_id, dedupe_key) do nothing
    returning 1
  `
  return rows.length
}

/** Takes back alerts of one kind about one child that have not gone out yet. Returns how many. */
export async function withdrawAlerts(tx: Tx, kind: AlertKind, enrolmentId: string): Promise<number> {
  const rows = await tx`
    delete from alert
     where outcome is null and attempts = 0 and kind = ${kind} and dedupe_key like ${`%:${enrolmentId}`}
    returning 1
  `
  return rows.length
}

type Waiting = { id: string; user_id: string; kind: string; params: Params; attempts: number }

/** Sends what is waiting. Safe to run twice at once: each alert is claimed first. */
export async function sendWaitingAlerts(tenantId: string): Promise<number> {
  if (!on()) return 0
  let sent = 0
  for (;;) {
    const batch = await withContext({ tenantId, userId: null }, async (tx) => {
      await tx`
        update alert set outcome = 'expired', finished_at = now()
         where outcome is null and attempts = 0 and send_after < now() - make_interval(hours => ${EXPIRES_HOURS})
      `
      // The later send_after is the claim: if this process dies, another
      // attempt follows, and the tag makes the phone replace the first.
      return tx<Waiting[]>`
        update alert set attempts = attempts + 1, send_after = now() + make_interval(mins => 2 * (attempts + 1))
         where id in (
           select id from alert where outcome is null and send_after <= now()
            order by send_after limit 50 for update skip locked
         )
        returning id, user_id, kind, params, attempts
      `
    })
    if (!batch.length) return sent

    const devices = await withContext({ tenantId, userId: null }, (tx) => tx<
      { id: string; user_id: string; token: string; locale: Locale }[]
    >`
      select d.id, d.user_id, d.token, d.locale
        from device d
        join user_session s on s.id = d.session_id and s.expires_at > now()
        join app_user u on u.id = d.user_id and u.status = 'active'
       where d.user_id in ${tx(batch.map((a) => a.user_id))}
    `)

    await Promise.all(batch.map(async (alert) => {
      const gone: string[] = []
      let delivered = false
      let failed = false
      for (const device of devices.filter((d) => d.user_id === alert.user_id)) {
        const text = renderAlert(alert.kind, alert.params, device.locale)
        if (!text) continue
        const data: Record<string, string> = { kind: alert.kind }
        if (alert.params.studentId) data.studentId = alert.params.studentId
        const result = await sendPush({ token: device.token, ...text, data, tag: alert.id }).catch((err: unknown) => {
          console.error('[push]', err instanceof Error ? err.message : err)
          return 'failed' as const
        })
        if (result === 'sent') delivered = true
        else if (result === 'gone') gone.push(device.id)
        else failed = true
      }
      // One of two phones failing is not worth alerting the other twice.
      const outcome = delivered ? 'sent' : !failed ? 'no_device' : alert.attempts >= MAX_ATTEMPTS ? 'failed' : null
      if (delivered) sent += 1
      await withContext({ tenantId, userId: null }, async (tx) => {
        if (gone.length) await tx`delete from device where id in ${tx(gone)}`
        if (outcome) await tx`update alert set outcome = ${outcome}, finished_at = now() where id = ${alert.id}`
      })
    }))
  }
}
