import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { env } from '../../env.js'
import { forbidden } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { whatsappEnabled } from '../../lib/whatsapp.js'
import { assertSchoolWide, assertStudentInScope } from '../../rbac/scope.js'
import { isOffice, loadEditable } from '../notices/routes.js'
import { loadAlertSetting } from './settings.js'
import { WHATSAPP_KINDS, WHATSAPP_LANGUAGES, whatsAppPreview } from './whatsapp-messages.js'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time such as 21:00')
const SAMPLE = { child: 'Riya', amount: '1,500', receiptNo: 'R-0042', exam: 'Half-yearly', title: 'School closed on Friday' }

/** One row per person told, those nobody reached first. */
async function logRows(tx: Tx, which: ReturnType<Tx>, office: boolean) {
  return tx<Record<string, unknown>[]>`
    with told as (
      select a.id, a.kind, a.params ->> 'child' as child, a.created_at, a.finished_at, a.send_after, a.problem, a.user_id,
             case when a.whatsapp_status = 'read' or nr.user_id is not null then 'opened'
                  when a.outcome = 'sent' then 'app'
                  when a.outcome = 'whatsapp' and a.whatsapp_status = 'delivered' then 'whatsapp'
                  when a.outcome = 'whatsapp' then 'whatsapp_sent'
                  when a.outcome is null then 'waiting'
                  when a.outcome = 'no_device' then 'no_phone'
                  else 'failed' end as state,
             case when a.params ? 'studentId' then a.dedupe_key else a.id::text end as family
        from alert a
        left join notice_read nr on a.kind = 'notice' and nr.user_id = a.user_id and nr.notice_id::text = split_part(a.dedupe_key, ':', 2)
       where ${which}
    ), marked as (
      select told.*, bool_or(state not in ('no_phone', 'failed')) over (partition by family) as family_told from told
    )
    select m.id, m.kind, m.child, m.state, m.problem, m.created_at as "at", m.finished_at as "finishedAt", m.send_after as "goesAt",
           -- Another parent of the same child got it, so nobody need ring.
           (m.state in ('no_phone', 'failed') and not m.family_told) as "toCall",
           coalesce(trim(g.first_name || ' ' || coalesce(g.last_name, '')), u.display_name) as name,
           -- A teacher sees parents' numbers, not colleagues'.
           coalesce(g.phone, ${office ? tx`u.phone` : tx`null`}) as phone,
           count(*) over ()::int as "total",
           count(*) filter (where m.state in ('no_phone', 'failed') and not m.family_told) over ()::int as "callTotal",
           count(*) filter (where m.state = 'waiting') over ()::int as "waitingTotal",
           count(*) filter (where m.state = 'opened') over ()::int as "openedTotal"
      from marked m
      join app_user u on u.id = m.user_id
      left join lateral (select first_name, last_name, phone from guardian where user_id = m.user_id and deleted_at is null limit 1) g on true
     order by "toCall" desc, m.kind = 'absent' desc, m.created_at desc, name
     limit 500
  `
}

/** Absent children none of whose parents can sign in: no alert was ever possible. */
async function absentWithNoLogin(tx: Tx, date: string) {
  return tx<Record<string, unknown>[]>`
    select st.id as "studentId", trim(st.first_name || ' ' || coalesce(st.last_name, '')) as child,
           trim(cl.name || ' ' || coalesce(sec.name, '')) as "className", contact.name, contact.phone
      from attendance_record ar
      join enrolment e on e.id = ar.enrolment_id
      join student st on st.id = e.student_id and st.deleted_at is null
      join class_level cl on cl.id = e.class_level_id
      left join section sec on sec.id = e.section_id
      left join lateral (
        select trim(g.first_name || ' ' || coalesce(g.last_name, '')) as name, g.phone
          from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
         where sg.student_id = st.id order by sg.is_primary_contact desc, sg.created_at limit 1
      ) contact on true
     where ar.date = ${date}::date and ar.period_id is null and ar.status = 'absent'
       and not exists (
         select 1 from student_guardian sg
           join guardian g on g.id = sg.guardian_id and g.deleted_at is null
           join app_user u on u.id = g.user_id and u.status = 'active'
          where sg.student_id = st.id)
     order by "className", child
  `
}

export async function alertOfficeRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ settings

  app.get('/alerts/settings', async (request) => {
    const principal = request.require('settings.manage')
    assertSchoolWide(principal.scope)
    return request.tx(async (tx) => {
      const { school, ...setting } = await loadAlertSetting(tx)
      return {
        ...setting,
        phoneAlerts: env().PUSH_DRIVER !== 'off',
        whatsappConnected: whatsappEnabled(),
        /** Without these, WhatsApp can only be seen leaving, not arriving. */
        whatsappReports: Boolean(env().WHATSAPP_APP_SECRET && env().WHATSAPP_VERIFY_TOKEN),
        canSwitchWhatsapp: principal.roles.includes('superadmin'),
        messages: WHATSAPP_KINDS.map((kind) => ({
          kind,
          text: Object.fromEntries(WHATSAPP_LANGUAGES.map((l) => [l, whatsAppPreview(kind, l, SAMPLE, school)])),
        })),
      }
    })
  })

  app.put('/alerts/settings', async (request) => {
    const principal = request.require('settings.manage')
    assertSchoolWide(principal.scope)
    const body = z
      .object({
        quietFrom: time.nullable(),
        quietTo: time.nullable(),
        whatsappKinds: z.array(z.enum(WHATSAPP_KINDS as [string, ...string[]])).max(20),
        whatsappLanguage: z.enum(WHATSAPP_LANGUAGES),
        whatsappOn: z.boolean().optional(),
        whatsappDailyLimit: z.number().int().min(1).max(100_000).optional(),
      })
      .refine((b) => (b.quietFrom === null) === (b.quietTo === null), { message: 'Give both quiet times, or neither.', path: ['quietTo'] })
      .refine((b) => b.quietFrom === null || b.quietFrom !== b.quietTo, { message: 'The two quiet times must differ.', path: ['quietTo'] })
      .parse(request.body)
    return request.tx(async (tx) => {
      const now = await loadAlertSetting(tx)
      const on = body.whatsappOn ?? now.whatsappOn
      const limit = body.whatsappDailyLimit ?? now.whatsappDailyLimit
      // BlackPrism pays for these messages.
      if ((on !== now.whatsappOn || limit !== now.whatsappDailyLimit) && !principal.roles.includes('superadmin')) {
        throw forbidden('Only BlackPrism can switch WhatsApp alerts on or change the daily limit.')
      }
      await tx`
        insert into alert_setting (tenant_id, quiet_from, quiet_to, whatsapp_on, whatsapp_daily_limit, whatsapp_kinds, whatsapp_language)
        values (app_current_tenant(), ${body.quietFrom}::time, ${body.quietTo}::time, ${on}, ${limit},
                ${[...new Set(body.whatsappKinds)]}::text[], ${body.whatsappLanguage})
        on conflict (tenant_id) do update
          set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, whatsapp_on = excluded.whatsapp_on,
              whatsapp_daily_limit = excluded.whatsapp_daily_limit, whatsapp_kinds = excluded.whatsapp_kinds,
              whatsapp_language = excluded.whatsapp_language
      `
      return { ok: true }
    })
  })

  // ---------------------------------------------------------- who got it

  /** A day's alerts for the office, or one notice's for whoever wrote it. */
  app.get('/alerts/log', async (request) => {
    const principal = request.require('notice.write')
    const query = z
      .object({ date: z.string().date().optional(), kind: z.string().max(40).optional(), noticeId: z.string().uuid().optional() })
      .parse(request.query)
    if (!query.noticeId) assertSchoolWide(principal.scope)
    return request.tx(async (tx) => {
      let notice: { title: string } | null = null
      const date = query.date ?? (await schoolToday(tx))
      if (query.noticeId) {
        await loadEditable(tx, principal, query.noticeId)
        notice = (await tx<{ title: string }[]>`select title from notice where id = ${query.noticeId}`)[0]!
      }
      const rows = await logRows(tx, query.noticeId
        ? tx`a.kind = 'notice' and a.dedupe_key = ${`notice:${query.noticeId}`}`
        : tx`a.created_at >= (select ${date}::date::timestamp at time zone timezone from tenant where id = app_current_tenant())
             and a.created_at < (select (${date}::date + 1)::timestamp at time zone timezone from tenant where id = app_current_tenant())
             and ${query.kind ? tx`a.kind = ${query.kind}` : tx`true`}`, isOffice(principal))
      const first = rows[0]
      return {
        date,
        notice,
        phoneAlerts: env().PUSH_DRIVER !== 'off',
        whatsappOn: whatsappEnabled() && (await loadAlertSetting(tx)).whatsappOn,
        total: first?.total ?? 0,
        toCall: first?.callTotal ?? 0,
        waiting: first?.waitingTotal ?? 0,
        opened: first?.openedTotal ?? 0,
        data: rows.map(({ total: _t, callTotal: _c, waitingTotal: _w, openedTotal: _o, ...row }) => row),
        noLogin: !query.noticeId && (!query.kind || query.kind === 'absent') ? await absentWithNoLogin(tx, date) : [],
      }
    })
  })

  // ------------------------------------------------------ a parent's wish

  app.put('/students/:id/guardians/:guardianId/whatsapp', async (request) => {
    const principal = request.require('student.write')
    const { id, guardianId } = z.object({ id: z.string().uuid(), guardianId: z.string().uuid() }).parse(request.params)
    const { on } = z.object({ on: z.boolean() }).parse(request.body)
    return request.tx(async (tx) => {
      await assertStudentInScope(tx, principal.scope, id)
      await tx`
        update guardian set whatsapp_alerts = ${on}
         where id = ${guardianId} and exists (select 1 from student_guardian where student_id = ${id} and guardian_id = ${guardianId})
      `
      return { on }
    })
  })
}
