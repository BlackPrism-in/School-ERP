import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { forbidden, notFound } from '../../lib/errors.js'

/**
 * What a parent sees in the app: their own children, and nothing else.
 *
 * Every query starts from guardian.user_id = the signed-in user, through
 * student_guardian. A child id that is not theirs answers 404, the same as
 * one that does not exist, so ids cannot be probed. Notices come from the
 * existing /notices feed, which already filters by audience.
 */

type Child = {
  studentId: string
  enrolmentId: string | null
  firstName: string
  lastName: string | null
  className: string | null
  sectionName: string | null
  rollNo: string | null
  relation: string
}

async function myChildren(tx: Tx, userId: string): Promise<Child[]> {
  return tx<Child[]>`
    select s.id as "studentId", e.id as "enrolmentId",
           s.first_name as "firstName", s.last_name as "lastName",
           cl.name as "className", sec.name as "sectionName", e.roll_no as "rollNo",
           sg.relation
      from guardian g
      join student_guardian sg on sg.guardian_id = g.id
      join student s on s.id = sg.student_id and s.deleted_at is null
      left join academic_session cur on cur.is_current
      left join enrolment e on e.student_id = s.id and e.session_id = cur.id
      left join class_level cl on cl.id = e.class_level_id
      left join section sec on sec.id = e.section_id
     where g.user_id = ${userId} and g.deleted_at is null
     order by cl.sort_order nulls last, s.first_name
  `
}

async function childOf(tx: Tx, userId: string, studentId: string): Promise<Child> {
  const child = (await myChildren(tx, userId)).find((c) => c.studentId === studentId)
  if (!child) throw notFound('No such child on your account.')
  return child
}

const idParam = z.object({ studentId: z.string().uuid() })

export async function parentRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (request) => {
    const principal = request.requirePrincipal()
    if (!principal.roles.includes('guardian')) throw forbidden('This is the parent view.')
  })

  /** GET /parent/children — the child switcher. */
  app.get('/parent/children', async (request) => {
    const { user } = request.requirePrincipal()
    return request.tx(async (tx) => {
      const [school] = await tx<{ name: string }[]>`select name from tenant where id = app_current_tenant()`
      return { school: school?.name ?? null, children: await myChildren(tx, user.userId) }
    })
  })

  /** GET /parent/children/:id/today — attendance today and this week, fees due. */
  app.get('/parent/children/:studentId/today', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const child = await childOf(tx, user.userId, studentId)
      const [todayRow] = await tx<{ today: string; weekStart: string }[]>`
        select to_char(d, 'YYYY-MM-DD') as today,
               to_char(date_trunc('week', d)::date, 'YYYY-MM-DD') as "weekStart"
          from (select (now() at time zone t.timezone)::date as d from tenant t where t.id = app_current_tenant()) x
      `
      const today = todayRow!.today

      const week = child.enrolmentId
        ? await tx<{ date: string; status: string }[]>`
            select to_char(date, 'YYYY-MM-DD') as date, status
              from attendance_record
             where enrolment_id = ${child.enrolmentId} and period_id is null
               and date between ${todayRow!.weekStart}::date and ${today}::date
             order by date
          `
        : []
      const [mark] = child.enrolmentId
        ? await tx<{ status: string; markedAt: Date; markedBy: string | null }[]>`
            select a.status, a.marked_at as "markedAt", u.display_name as "markedBy"
              from attendance_record a left join app_user u on u.id = a.marked_by
             where a.enrolment_id = ${child.enrolmentId} and a.period_id is null and a.date = ${today}::date
          `
        : []
      const due = child.enrolmentId
        ? await tx<{ invoiceNo: string; dueDate: string; balance: string }[]>`
            select invoice_no as "invoiceNo", to_char(due_date, 'YYYY-MM-DD') as "dueDate",
                   balance_amount as balance
              from invoice_balance
             where enrolment_id = ${child.enrolmentId} and balance_amount > 0
             order by due_date
          `
        : []

      return {
        child,
        today,
        weekStart: todayRow!.weekStart,
        attendance: mark ?? null,
        week,
        nextDue: due[0] ? { ...due[0], balance: Number(due[0].balance) } : null,
        totalDue: due.reduce((sum, d) => sum + Number(d.balance), 0),
      }
    })
  })

  /** GET /parent/children/:id/fees — to pay now, coming up, receipts. */
  app.get('/parent/children/:studentId/fees', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const child = await childOf(tx, user.userId, studentId)
      if (!child.enrolmentId) return { child, dueNow: [], upcoming: [], receipts: [] }

      const open = await tx<{ invoiceNo: string; title: string | null; dueDate: string; overdue: boolean; balance: string }[]>`
        select b.invoice_no as "invoiceNo", fi.name as title,
               to_char(b.due_date, 'YYYY-MM-DD') as "dueDate",
               b.due_date <= (now() at time zone t.timezone)::date + 30 as overdue,
               b.balance_amount as balance
          from invoice_balance b
          join invoice i on i.id = b.invoice_id
          left join fee_instalment fi on fi.id = i.fee_instalment_id
          join tenant t on t.id = b.tenant_id
         where b.enrolment_id = ${child.enrolmentId} and b.balance_amount > 0
         order by b.due_date
      `
      const receipts = await tx<{ receiptNo: string; paidOn: string; amount: string; method: string }[]>`
        select receipt_no as "receiptNo", to_char(paid_on, 'YYYY-MM-DD') as "paidOn", amount, method
          from payment
         where enrolment_id = ${child.enrolmentId} and status = 'completed'
         order by paid_on desc, created_at desc
      `
      const shape = (r: (typeof open)[number]) => ({
        invoiceNo: r.invoiceNo,
        title: r.title,
        dueDate: r.dueDate,
        balance: Number(r.balance),
      })
      return {
        child,
        // Due within 30 days (or already late) is "pay now"; the rest is ahead.
        dueNow: open.filter((r) => r.overdue).map(shape),
        upcoming: open.filter((r) => !r.overdue).map(shape),
        receipts: receipts.map((r) => ({ ...r, amount: Number(r.amount) })),
        // Online payment is switched on with Razorpay; until then the app says
        // to pay at the school office rather than showing a button that fails.
        onlinePayment: false,
      }
    })
  })
}
