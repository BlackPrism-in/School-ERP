import type { Tx } from '../../db/client.js'
import { withContext } from '../../db/context.js'
import { env } from '../../env.js'
import { sendPush } from '../../lib/fcm.js'
import { normalizeIndianMobile } from '../../lib/phone.js'
import { sendWhatsAppAlert, whatsappEnabled } from '../../lib/whatsapp.js'
import { renderAlert, type AlertKind, type Locale } from './messages.js'
import { loadAlertSetting } from './settings.js'
import { whatsAppTemplate } from './whatsapp-messages.js'

type Params = Record<string, string>

/** An alert this late would only confuse: "absent today" read tomorrow. */
const EXPIRES_HOURS = 12
const MAX_ATTEMPTS = 5

const pushOn = () => env().PUSH_DRIVER !== 'off'
/** Is there any way at all to send? Otherwise nothing is queued. */
const canSend = (tx: Tx) =>
  pushOn() ? tx`true` : whatsappEnabled() ? tx`exists (select 1 from alert_setting where whatsapp_on)` : tx`false`

/** These are about right now, so they go out even in the school's quiet hours. */
const AT_ONCE = new Set<AlertKind>([
  'absent', 'attendance_corrected', 'fee_received', 'cover', 'leave_requested', 'leave_approved', 'leave_rejected',
])
const when = (tx: Tx, kind: AlertKind, at: Date, urgent: boolean) =>
  urgent || AT_ONCE.has(kind) ? tx`${at}::timestamptz` : tx`after_quiet_hours(${at}::timestamptz)`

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
  urgent = false,
): Promise<number> {
  if (!userIds.length) return 0
  const rows = await tx`
    insert into alert (tenant_id, user_id, kind, params, dedupe_key, send_after)
    select app_current_tenant(), u.id, ${kind}, ${tx.json(params)}, ${key}, ${when(tx, kind, sendAfter, urgent)}
      from app_user u where u.id in ${tx([...new Set(userIds)])} and u.status = 'active' and ${canSend(tx)}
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
  if (!enrolmentIds.length) return 0
  const rows = await tx`
    insert into alert (tenant_id, user_id, kind, params, dedupe_key, send_after)
    select distinct on (g.user_id, e.id) app_current_tenant(), g.user_id, ${kind},
           ${tx.json(params)}::jsonb || jsonb_build_object('child', st.first_name, 'studentId', st.id),
           ${key} || ':' || e.id, ${when(tx, kind, sendAfter, false)}
      from enrolment e
      join student st on st.id = e.student_id and st.deleted_at is null
      join student_guardian sg on sg.student_id = st.id
      join guardian g on g.id = sg.guardian_id and g.deleted_at is null
      join app_user u on u.id = g.user_id and u.status = 'active'
     where e.id in ${tx([...new Set(enrolmentIds)])} and ${canSend(tx)}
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
type Device = { id: string; user_id: string; token: string; locale: Locale }
type Ending = { outcome: 'sent' | 'whatsapp' | 'no_device' | 'failed' | null; whatsappId?: string | null; problem?: string }

/** Every phone this person is signed in on. */
async function push(alert: Waiting, devices: Device[], gone: string[]): Promise<'sent' | 'none' | 'failed'> {
  let result: 'sent' | 'none' | 'failed' = 'none'
  for (const device of devices) {
    const text = renderAlert(alert.kind, alert.params, device.locale)
    if (!text) continue
    const data: Record<string, string> = { kind: alert.kind }
    if (alert.params.studentId) data.studentId = alert.params.studentId
    const reply = await sendPush({ token: device.token, ...text, data, tag: alert.id }).catch((err: unknown) => {
      console.error('[push]', err instanceof Error ? err.message : err)
      return 'failed' as const
    })
    // One of two phones failing is not worth alerting the other twice.
    if (reply === 'sent') result = 'sent'
    else if (reply === 'gone') gone.push(device.id)
    else if (result === 'none') result = 'failed'
  }
  return result
}

/**
 * Sends what is waiting: to the app first, and by WhatsApp to a parent whose
 * phone has no app, if the school has that on. Safe to run twice at once,
 * because each alert is claimed first.
 */
export async function sendWaitingAlerts(tenantId: string): Promise<number> {
  if (!pushOn() && !whatsappEnabled()) return 0
  const inSchool = <T>(fn: (tx: Tx) => Promise<T>) => withContext({ tenantId, userId: null }, fn)
  let sent = 0
  for (;;) {
    const batch = await inSchool(async (tx) => {
      await tx`
        update alert set outcome = 'expired', finished_at = now(), problem = 'It was too late to be useful.'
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

    const people = batch.map((a) => a.user_id)
    const { devices, phones, setting } = await inSchool(async (tx) => {
      const setting = await loadAlertSetting(tx)
      const devices = pushOn()
        ? await tx<Device[]>`
            select d.id, d.user_id, d.token, d.locale
              from device d
              join user_session s on s.id = d.session_id and s.expires_at > now()
              join app_user u on u.id = d.user_id and u.status = 'active'
             where d.user_id in ${tx(people)}
          `
        : []
      // Parents only, and only those who have not said no.
      const phones = setting.whatsappOn && whatsappEnabled()
        ? await tx<{ user_id: string; phone: string }[]>`
            select g.user_id, g.phone from guardian g join app_user u on u.id = g.user_id and u.status = 'active'
             where g.user_id in ${tx(people)} and g.deleted_at is null and g.whatsapp_alerts
          `
        : []
      return { devices, phones, setting }
    })
    let left = setting.whatsappDailyLimit - setting.whatsappUsed

    const byWhatsApp = async (alert: Waiting): Promise<Ending | null> => {
      const phone = normalizeIndianMobile(phones.find((p) => p.user_id === alert.user_id)?.phone ?? '')
      const template = setting.whatsappKinds.includes(alert.kind) ? whatsAppTemplate(alert.kind, alert.params, setting.school) : null
      if (!phone || !template) return null
      // Sign-in codes share the number's daily allowance, so alerts stop short of it.
      if (left <= 0) return { outcome: 'failed', problem: 'Today’s WhatsApp limit for the school was reached.' }
      left -= 1
      const reply = await sendWhatsAppAlert({ to: phone, template: template.name, language: setting.whatsappLanguage, values: template.values })
      if (reply.result === 'sent') return { outcome: 'whatsapp', whatsappId: reply.id }
      left += 1
      return { outcome: reply.result === 'retry' && alert.attempts < MAX_ATTEMPTS ? null : 'failed', problem: reply.problem }
    }

    const gone: string[] = []
    const ended: { id: string; outcome: string | null; problem: string | null; whatsapp_id: string | null }[] = []
    const record = (rows: typeof ended) => inSchool((tx) => tx`
      update alert a set outcome = r.outcome, problem = r.problem,
             finished_at = case when r.outcome is not null then now() end,
             whatsapp_id = r.whatsapp_id,
             whatsapp_status = case when r.outcome = 'whatsapp' then 'accepted' end
        from jsonb_to_recordset(${tx.json(rows)}::jsonb) as r(id uuid, outcome text, problem text, whatsapp_id text)
       where a.id = r.id
    `)
    const results = await Promise.allSettled(batch.map(async (alert) => {
      const app = await push(alert, devices.filter((d) => d.user_id === alert.user_id), gone)
      const ending: Ending =
        app === 'sent'
          ? { outcome: 'sent' }
          : (await byWhatsApp(alert)) ??
            (app === 'none' ? { outcome: 'no_device' } : { outcome: alert.attempts >= MAX_ATTEMPTS ? 'failed' : null, problem: 'Their phone could not be reached.' })
      if (ending.outcome === 'sent' || ending.outcome === 'whatsapp') sent += 1
      const row = { id: alert.id, outcome: ending.outcome, problem: ending.problem ?? null, whatsapp_id: ending.whatsappId ?? null }
      // At once: Meta may report on it any moment, and a second WhatsApp would
      // not replace the first. The rest wait for each other, so that sending to
      // a whole school does not take every connection from the people using it.
      if (ending.outcome === 'whatsapp') await record([row])
      else ended.push(row)
    }))
    if (ended.length) await record(ended)
    if (gone.length) await inSchool((tx) => tx`delete from device where id in ${tx(gone)}`)
    const failed = results.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
  }
}
