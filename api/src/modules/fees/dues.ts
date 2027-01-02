import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { assertSchoolWide, assertStudentInScope } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'
import { env } from '../../env.js'
import { whatsappEnabled } from '../../lib/whatsapp.js'
import { schoolDate, schoolToday } from '../../lib/school-day.js'
import { alertFamilies } from '../alerts/alerts.js'
import { renderAlert } from '../alerts/messages.js'
import { loadAlertSetting } from '../alerts/settings.js'
import { whatsAppPreview } from '../alerts/whatsapp-messages.js'
import { isOldDue, latestEnrolment } from './bills.js'
import { lockStudentFees, refreshInvoiceStatuses } from './receipts.js'

/**
 * What happens when a fee is not paid: the fine, its waiver, the list of who
 * owes, and the reminder.
 */

const rupeeAmount = z
  .union([z.number(), z.string()])
  .transform(String)
  .refine((v) => /^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) > 0, 'Enter an amount above zero, with at most two decimal places')

const fineRule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none'), includeLate: z.boolean().default(false) }),
  z.object({
    type: z.literal('fixed'), amount: rupeeAmount,
    graceDays: z.number().int().min(0).max(90).default(0), includeLate: z.boolean().default(false),
  }),
  z.object({
    type: z.literal('per_day'), amount: rupeeAmount, max: rupeeAmount,
    graceDays: z.number().int().min(0).max(90).default(0), includeLate: z.boolean().default(false),
  }),
])

const chosen = z.object({ studentIds: z.array(z.string().uuid()).min(1).max(2000).optional() }).optional()

type Target = { enrolmentId: string; name: string; state: 'ready' | 'whatsapp' | 'off' | 'today' | 'no_phone' }

/**
 * The families a reminder would go to: the ones chosen, or everyone with a
 * fee late or due within a week. `state` says what would happen to each.
 */
async function remindTargets(tx: Tx, today: string, studentIds?: string[], byWhatsApp = false): Promise<Target[]> {
  return tx<Target[]>`
    with owing as (
      select e.student_id
        from invoice_balance b join enrolment e on e.id = b.enrolment_id
       where b.balance_amount > 0
         and ${studentIds ? tx`e.student_id in ${tx(studentIds)}` : tx`b.due_date <= ${today}::date + 7`}
       group by e.student_id
    )
    select e.id as "enrolmentId", trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name,
           case when not st.fee_reminders then 'off'
                when reach.accounts > 0 and reach.reminded = reach.accounts then 'today'
                when reach.phones > 0 then 'ready'
                when ${byWhatsApp} and reach.numbers > 0 then 'whatsapp'
                else 'no_phone' end as state
      from owing
      join student st on st.id = owing.student_id and st.deleted_at is null
      cross join lateral (${latestEnrolment(tx, tx`st.id`)}) e
      cross join lateral (
        select count(*) as accounts,
               count(*) filter (where exists (
                 select 1 from alert a
                  where a.user_id = u.id and a.dedupe_key = 'reminder:' || ${today}::text || ':' || e.id)) as reminded,
               count(*) filter (where g.whatsapp_alerts) as numbers,
               count(*) filter (where ${env().PUSH_DRIVER !== 'off'} and exists (
                 select 1 from device d join user_session s on s.id = d.session_id and s.expires_at > now()
                  where d.user_id = u.id)) as phones
          from student_guardian sg
          join guardian g on g.id = sg.guardian_id and g.deleted_at is null
          join app_user u on u.id = g.user_id and u.status = 'active'
         where sg.student_id = st.id
      ) reach
     order by name
  `
}

export async function duesRoutes(app: FastifyInstance) {
  // ----------------------------------------------------------- late fine

  app.get('/fees/fine-rule', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => {
      const [rule] = await tx<Record<string, unknown>[]>`
        select charge_type as type, charge_value::text as amount, max_amount::text as max, grace_days as "graceDays"
          from fine_rule where fee_head_id is null and is_active
      `
      return { rule: rule ?? null }
    })
  })

  /**
   * The rule reaches bills that are not late yet, and new ones. Bills already
   * late keep the terms the family was given unless the office says otherwise,
   * and a paid bill is never touched. Old dues never get a fine.
   */
  app.put('/fees/fine-rule', async (request) => {
    assertSchoolWide(request.require('fee.configure').scope)
    const body = fineRule.parse(request.body)
    const terms = {
      type: body.type === 'none' ? null : body.type,
      value: body.type === 'none' ? null : body.amount,
      max: body.type === 'per_day' ? body.max : null,
      grace: body.type === 'none' ? null : body.graceDays,
    }
    if (body.type === 'per_day' && Number(body.max) < Number(body.amount)) {
      throw badRequest('The most a fine can reach must be at least one day’s fine.', 'fine_max_too_small')
    }
    return request.tx(async (tx) => {
      if (terms.type) {
        await tx`
          insert into fine_rule (tenant_id, name, charge_type, charge_value, max_amount, grace_days, is_active)
          values (app_current_tenant(), 'Late fine', ${terms.type}, ${terms.value}::numeric, ${terms.max}::numeric, ${terms.grace}, true)
          on conflict (tenant_id) where fee_head_id is null
          do update set charge_type = excluded.charge_type, charge_value = excluded.charge_value,
                        max_amount = excluded.max_amount, grace_days = excluded.grace_days, is_active = true
        `
      } else {
        await tx`update fine_rule set is_active = false where fee_head_id is null`
      }
      const changed = await tx<{ id: string }[]>`
        update invoice i
           set fine_type = ${terms.type}, fine_value = ${terms.value}::numeric,
               fine_max = ${terms.max}::numeric, fine_grace_days = ${terms.grace}::int
         where status in ('issued', 'partly_paid')
           and (due_date >= ${schoolDate(tx)} or ${body.includeLate})
           and (fine_type, fine_value, fine_max, fine_grace_days)
               is distinct from (${terms.type}::text, ${terms.value}::numeric, ${terms.max}::numeric, ${terms.grace}::int)
           and not (${isOldDue(tx)})
        returning i.id
      `
      // Dropping a fine can leave nothing to pay.
      await refreshInvoiceStatuses(tx, { invoiceIds: changed.map((r) => r.id) })
      return { ok: true, bills: changed.length }
    })
  })

  /** Forgives some or all of a fine not yet paid. Kept for good, with the reason and the name. */
  app.post('/fees/invoices/:id/waive-fine', async (request, reply) => {
    const principal = request.require('fee.concession')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        amount: rupeeAmount.optional(),
        reason: z.string().trim().min(3).max(300),
        stopFine: z.boolean().default(false),
      })
      .parse(request.body)
    return request.tx(async (tx) => {
      const [invoice] = await tx<{ enrolment_id: string; student_id: string }[]>`
        select i.enrolment_id, e.student_id from invoice i join enrolment e on e.id = i.enrolment_id where i.id = ${id}
      `
      if (!invoice) throw notFound('No such bill.')
      await assertStudentInScope(tx, principal.scope, invoice.student_id)
      await lockStudentFees(tx, invoice.enrolment_id)

      const [fine] = await tx<{ left: string; amount: string; over: boolean }[]>`
        select x.left::text, coalesce(${body.amount ?? null}::numeric, x.left)::numeric(12,2)::text as amount,
               coalesce(${body.amount ?? null}::numeric, 0) > x.left as over
          from (select least(fine_amount, balance_amount) as left from invoice_balance where invoice_id = ${id}) x
      `
      if (!fine || Number(fine.left) <= 0) throw conflict('There is no unpaid fine on this bill.', 'no_fine')
      if (fine.over) throw badRequest(`The fine still to pay is ₹${fine.left}. Waive that much or less.`, 'waiver_too_large')

      await tx`
        insert into fine_waiver (tenant_id, invoice_id, amount, stops_fine, reason, waived_by, waived_on)
        values (app_current_tenant(), ${id}, ${fine.amount}::numeric, ${body.stopFine}, ${body.reason},
                ${principal.user.userId}, ${schoolDate(tx)})
      `
      await refreshInvoiceStatuses(tx, { invoiceIds: [id] })
      reply.code(201)
      return { waived: fine.amount }
    })
  })

  // ---------------------------------------------------------- who owes

  /** One row per student, last year's dues included, latest first to have been due. */
  app.get('/fees/outstanding', async (request) => {
    const principal = request.require('fee.read')
    assertSchoolWide(principal.scope)
    const phones = principal.permissions.has('student.read')
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        with owing as (
          select e.student_id,
                 sum(b.balance_amount) as total,
                 coalesce(sum(b.balance_amount) filter (where b.due_date < today.d), 0) as late,
                 sum(least(b.fine_amount, b.balance_amount)) as fine,
                 min(b.due_date) as first_due,
                 min(b.due_date) < today.d as overdue,
                 greatest(today.d - min(b.due_date), 0) as days_late,
                 min(b.due_date) <= today.d + 7 as due_soon
            from invoice_balance b
            join enrolment e on e.id = b.enrolment_id
            cross join (select ${schoolDate(tx)} as d) today
           where b.balance_amount > 0
           group by e.student_id, today.d
        )
        select st.id as "studentId",
               trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name,
               st.admission_no as "admissionNo",
               cl.name as "className", sec.name as "sectionName", sec.id as "sectionId",
               o.total::text as outstanding, o.late::text as "lateAmount", o.fine::text as fine,
               to_char(o.first_due, 'YYYY-MM-DD') as "earliestDue",
               o.overdue, o.days_late as "daysLate", o.due_soon as "dueSoon",
               st.fee_reminders as reminders,
               ${phones ? tx`contact.name` : tx`null`} as "contactName",
               ${phones ? tx`contact.phone` : tx`null`} as "contactPhone",
               reminder.sent_on as "remindedOn", reminder.result as "reminderResult"
          from owing o
          join student st on st.id = o.student_id and st.deleted_at is null
          cross join lateral (${latestEnrolment(tx, tx`st.id`)}) e
          join class_level cl on cl.id = e.class_level_id
          left join section sec on sec.id = e.section_id
          left join lateral (
            select trim(g.first_name || ' ' || coalesce(g.last_name, '')) as name, g.phone
              from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
             where sg.student_id = st.id
             order by sg.is_primary_contact desc, sg.created_at limit 1
          ) contact on true
          -- The last reminder, and whether any of the family's phones got it.
          left join lateral (
            select split_part(a.dedupe_key, ':', 2) as sent_on,
                   case when bool_or(a.outcome in ('sent', 'whatsapp')) then 'sent'
                        when bool_or(a.outcome is null) then 'waiting'
                        when bool_or(a.outcome in ('failed', 'expired')) then 'failed'
                        else 'no_phone' end as result
              from alert a
             where a.kind = 'fee_reminder' and a.params ->> 'studentId' = st.id::text
             group by a.dedupe_key order by max(a.created_at) desc limit 1
          ) reminder on true
         order by o.overdue desc, o.first_due, name
      `
      return { data: rows }
    })
  })

  // ----------------------------------------------------------- reminders

  /** What would be sent, to whom, before anyone presses send. */
  app.post('/fees/remind/preview', async (request) => {
    const principal = request.require('fee.collect')
    assertSchoolWide(principal.scope)
    const body = chosen.parse(request.body ?? undefined)
    return request.tx(async (tx) => {
      const setting = await loadAlertSetting(tx)
      const whatsapp = whatsappEnabled() && setting.whatsappOn && setting.whatsappKinds.includes('fee_reminder')
      const targets = await remindTargets(tx, await schoolToday(tx), body?.studentIds, whatsapp)
      const names = (state: Target['state']) => targets.filter((t) => t.state === state).map((t) => t.name)
      const ready = names('ready')
      const child = (ready[0] ?? targets[0]?.name ?? 'your child').split(' ')[0]!
      return {
        alertsOn: env().PUSH_DRIVER !== 'off' || whatsapp,
        message: renderAlert('fee_reminder', { child }, 'en'),
        whatsappMessage: whatsapp ? whatsAppPreview('fee_reminder', setting.whatsappLanguage, { child }, setting.school) : null,
        whatsappLeft: whatsapp ? Math.max(0, setting.whatsappDailyLimit - setting.whatsappUsed) : 0,
        students: targets.length,
        ready,
        byWhatsApp: names('whatsapp'),
        noPhone: names('no_phone'),
        remindedToday: names('today'),
        off: names('off'),
      }
    })
  })

  /** Alerts the families. At most once a day each. */
  app.post('/fees/remind', async (request) => {
    const principal = request.require('fee.collect')
    assertSchoolWide(principal.scope)
    const body = chosen.parse(request.body ?? undefined)
    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      const targets = (await remindTargets(tx, today, body?.studentIds)).filter((t) => t.state !== 'off')
      const alerted = await alertFamilies(tx, targets.map((t) => t.enrolmentId), 'fee_reminder', {}, `reminder:${today}`)
      return { students: targets.length, alerted }
    })
  })

  /** For a family the office has agreed something with. */
  app.put('/fees/student/:studentId/reminders', async (request) => {
    const principal = request.require('fee.collect')
    const { studentId } = z.object({ studentId: z.string().uuid() }).parse(request.params)
    const { on } = z.object({ on: z.boolean() }).parse(request.body)
    return request.tx(async (tx) => {
      await assertStudentInScope(tx, principal.scope, studentId)
      await tx`update student set fee_reminders = ${on} where id = ${studentId}`
      return { on }
    })
  })
}
