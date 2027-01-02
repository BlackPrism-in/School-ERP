import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { forbidden, notFound } from '../../lib/errors.js'
import { schoolProfile } from '../school/routes.js'
import { examCards } from '../exams/cards.js'
import { attachments } from '../files/routes.js'
import { billJoins, billTitle } from '../fees/bills.js'
import { onlinePaymentOffer } from '../fees/online.js'
import { receiptPaper } from '../fees/receipt-paper.js'
import { timetableOf } from '../timetable/routes.js'
import { schoolDate, schoolToday } from '../../lib/school-day.js'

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
  sectionId: string | null
  firstName: string
  lastName: string | null
  className: string | null
  sectionName: string | null
  rollNo: string | null
  relation: string
}

async function myChildren(tx: Tx, userId: string): Promise<Child[]> {
  return tx<Child[]>`
    select s.id as "studentId", e.id as "enrolmentId", e.section_id as "sectionId",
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

type HomeworkItem = {
  id: string
  title: string
  body: string
  dueDate: string
  subjectName: string
  setBy: string | null
  seen: boolean
  files: { id: string; name: string; type: string; size: number }[]
}

/** Homework for the child's present class: what is due, and the last two weeks. */
async function homeworkFor(tx: Tx, child: Child, today: string): Promise<HomeworkItem[]> {
  if (!child.enrolmentId || !child.sectionId) return []
  return tx<HomeworkItem[]>`
    select h.id, h.title, h.body, to_char(h.due_date, 'YYYY-MM-DD') as "dueDate",
           sub.name as "subjectName", u.display_name as "setBy",
           (hs.homework_id is not null) as seen,
           ${attachments(tx, 'homework', tx`h.id`)} as files
      from homework h
      join subject sub on sub.id = h.subject_id
      left join app_user u on u.id = h.created_by
      left join homework_seen hs on hs.homework_id = h.id and hs.enrolment_id = ${child.enrolmentId}
     where h.section_id = ${child.sectionId} and h.deleted_at is null
       and h.due_date >= ${today}::date - 14
     -- Still to do first, soonest first; then the past, newest first.
     order by (h.due_date < ${today}::date),
              case when h.due_date >= ${today}::date then h.due_date end,
              h.due_date desc, h.created_at
  `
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
      const [school, children] = await Promise.all([schoolProfile(tx), myChildren(tx, user.userId)])
      return { school: school.name, officePhone: school.phone, children }
    })
  })

  /** GET /parent/children/:id/today — attendance today and this week, fees due. */
  app.get('/parent/children/:studentId/today', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const [child, [day]] = await Promise.all([
        childOf(tx, user.userId, studentId),
        tx<{ today: string; weekStart: string }[]>`
          select to_char(d, 'YYYY-MM-DD') as today,
                 to_char(date_trunc('week', d)::date, 'YYYY-MM-DD') as "weekStart"
            from (select ${schoolDate(tx)} as d) x
        `,
      ])
      const { today, weekStart } = day!

      const [week, [mark], due, homework] = await Promise.all([
        child.enrolmentId
          ? tx<{ date: string; status: string }[]>`
              select to_char(date, 'YYYY-MM-DD') as date, status
                from attendance_record
               where enrolment_id = ${child.enrolmentId} and period_id is null
                 and date between ${weekStart}::date and ${today}::date
               order by date
            `
          : [],
        child.enrolmentId
          ? tx<{ status: string; markedAt: Date; markedBy: string | null }[]>`
              select a.status, a.marked_at as "markedAt", u.display_name as "markedBy"
                from attendance_record a left join app_user u on u.id = a.marked_by
               where a.enrolment_id = ${child.enrolmentId} and a.period_id is null and a.date = ${today}::date
            `
          : [],
        tx<{ invoiceNo: string; title: string | null; dueDate: string; late: boolean; balance: string; fine: string }[]>`
          select b.invoice_no as "invoiceNo", ${billTitle(tx)} as title,
                 to_char(b.due_date, 'YYYY-MM-DD') as "dueDate", b.due_date < ${today}::date as late,
                 b.balance_amount as balance, least(b.fine_amount, b.balance_amount) as fine
            from invoice_balance b
            join invoice i on i.id = b.invoice_id
            join enrolment e on e.id = b.enrolment_id and e.student_id = ${studentId}
            ${billJoins(tx)}
           where b.balance_amount > 0
           order by b.due_date
        `,
        homeworkFor(tx, child, today),
      ])

      return {
        child,
        today,
        weekStart,
        attendance: mark ?? null,
        week,
        nextDue: due[0] ? { ...due[0], balance: Number(due[0].balance), fine: Number(due[0].fine) } : null,
        totalDue: due.reduce((sum, d) => sum + Number(d.balance), 0),
        // What is still to be handed in.
        homework: homework.filter((h) => h.dueDate >= today),
      }
    })
  })

  /** GET /parent/children/:id/fees — to pay now, coming up, receipts. */
  app.get('/parent/children/:studentId/fees', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      // Asked together; a child who is not theirs refuses the lot.
      // Every year the child has been here: a fee left over from last year
      // is still owed, and its receipts still matter.
      const [child, open, receipts, offer] = await Promise.all([
        childOf(tx, user.userId, studentId),
        tx<{ invoiceId: string; invoiceNo: string; title: string | null; dueDate: string; late: boolean; payNow: boolean; balance: string; fine: string }[]>`
        select b.invoice_id as "invoiceId", b.invoice_no as "invoiceNo",
               ${billTitle(tx)} as title,
               to_char(b.due_date, 'YYYY-MM-DD') as "dueDate",
               b.due_date < (now() at time zone t.timezone)::date as late,
               b.due_date <= (now() at time zone t.timezone)::date + 30 as "payNow",
               b.balance_amount as balance, least(b.fine_amount, b.balance_amount) as fine
          from invoice_balance b
          join invoice i on i.id = b.invoice_id
          join enrolment e on e.id = b.enrolment_id and e.student_id = ${studentId}
          ${billJoins(tx)}
          join tenant t on t.id = b.tenant_id
         where b.balance_amount > 0
         order by b.due_date
        `,
        tx<{ id: string; receiptNo: string; paidOn: string; amount: string; method: string }[]>`
        select id, receipt_no as "receiptNo", to_char(paid_on, 'YYYY-MM-DD') as "paidOn", amount, method
          from payment
         where enrolment_id in (select id from enrolment where student_id = ${studentId}) and status = 'completed'
         order by paid_on desc, created_at desc
        `,
        onlinePaymentOffer(tx),
      ])
      const shape = (r: (typeof open)[number]) => ({
        invoiceId: r.invoiceId,
        invoiceNo: r.invoiceNo,
        title: r.title,
        dueDate: r.dueDate,
        late: r.late,
        balance: Number(r.balance),
        // Already inside the balance; shown so the amount explains itself.
        fine: Number(r.fine),
      })
      return {
        child,
        // Due within 30 days (or already late) is "pay now"; the rest is ahead.
        dueNow: open.filter((r) => r.payNow).map(shape),
        upcoming: open.filter((r) => !r.payNow).map(shape),
        receipts: receipts.map((r) => ({ ...r, amount: Number(r.amount) })),
        // Off until the school is set up with Razorpay: the app then says to
        // pay at the school office rather than showing a button that fails.
        onlinePayment: offer.enabled,
        convenienceFee: offer.convenienceFee,
        testMode: offer.testMode,
      }
    })
  })

  /** GET /parent/children/:id/homework — what is due, and the last two weeks. */
  app.get('/parent/children/:studentId/homework', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const child = await childOf(tx, user.userId, studentId)
      const today = await schoolToday(tx)
      return { child, today, data: await homeworkFor(tx, child, today) }
    })
  })

  app.get('/parent/children/:studentId/timetable', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const child = await childOf(tx, user.userId, studentId)
      return { child, today: await schoolToday(tx), data: child.sectionId ? await timetableOf(tx, child.sectionId) : [] }
    })
  })

  app.post('/parent/children/:studentId/homework/:homeworkId/seen', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId, homeworkId } = idParam.extend({ homeworkId: z.string().uuid() }).parse(request.params)
    return request.tx(async (tx) => {
      const child = await childOf(tx, user.userId, studentId)
      const [homework] = await tx`
        select 1 from homework
         where id = ${homeworkId} and deleted_at is null
           and section_id = ${child.sectionId}::uuid
      `
      if (!homework || !child.enrolmentId) throw notFound('No such homework.')
      await tx`
        insert into homework_seen (homework_id, enrolment_id, tenant_id, seen_by)
        values (${homeworkId}, ${child.enrolmentId}, app_current_tenant(), ${user.userId})
        on conflict do nothing
      `
      return { id: homeworkId, seen: true }
    })
  })

  /** GET /parent/children/:id/results — published exams only, this year and before. */
  app.get('/parent/children/:studentId/results', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      // Asked together; a child who is not theirs refuses the lot.
      const [child, rows] = await Promise.all([childOf(tx, user.userId, studentId), tx<
        {
          examId: string; name: string; sessionName: string; className: string; publishedAt: Date | null
          obtained: string; maxMarks: string; percentage: string | null; grade: string | null
          outcome: string | null; subjects: unknown
        }[]
      >`
        select ex.id as "examId", ex.name, ses.name as "sessionName", cl.name as "className",
               ex.published_at as "publishedAt",
               r.obtained_marks as obtained, r.max_marks as "maxMarks", r.outcome,
               case when r.outcome <> 'absent' then r.percentage end as percentage,
               case when r.outcome <> 'absent' then r.grade end as grade,
               coalesce((
                 select json_agg(json_build_object(
                          'name', sub.name, 'obtained', m.total_marks, 'maxMarks', es.total_max,
                          'passMarks', es.pass_marks, 'absent', m.is_absent) order by sub.name)
                   from exam_subject es
                   join subject sub on sub.id = es.subject_id
                   join mark m on m.exam_subject_id = es.id and m.enrolment_id = r.enrolment_id
                  where es.exam_id = ex.id
               ), '[]'::json) as subjects
          from exam_result r
          join enrolment e on e.id = r.enrolment_id and e.student_id = ${studentId}
          join exam ex on ex.id = r.exam_id and ex.status in ('published', 'locked')
          join academic_session ses on ses.id = ex.session_id
          join class_level cl on cl.id = ex.class_level_id
         order by ex.published_at desc nulls last
      `])
      return {
        child,
        data: rows.map((r) => ({
          ...r,
          obtained: Number(r.obtained),
          maxMarks: Number(r.maxMarks),
          percentage: r.percentage === null ? null : Number(r.percentage),
        })),
      }
    })
  })

  /** GET /parent/children/:id/receipt/:paymentId — one receipt, to print. A reversed payment has no paper here, as it is not in their list. */
  app.get('/parent/children/:studentId/receipt/:paymentId', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId, paymentId } = idParam.extend({ paymentId: z.string().uuid() }).parse(request.params)
    return request.tx(async (tx) => {
      const [, paper] = await Promise.all([
        childOf(tx, user.userId, studentId),
        receiptPaper(tx, tx`p.id = ${paymentId} and p.status = 'completed' and e.student_id = ${studentId}`),
      ])
      if (!paper) throw notFound('No such receipt.')
      return paper
    })
  })

  /** GET /parent/children/:id/report-card/:examId — one published exam, to print. No rank: that is the school's to share. */
  app.get('/parent/children/:studentId/report-card/:examId', async (request) => {
    const { user } = request.requirePrincipal()
    const { studentId, examId } = idParam.extend({ examId: z.string().uuid() }).parse(request.params)
    return request.tx(async (tx) => {
      const [, card] = await Promise.all([
        childOf(tx, user.userId, studentId),
        examCards(tx, examId, 'report', tx`e.student_id = ${studentId}`, { rank: false }),
      ])
      if (!card.students.length) throw notFound('No result for this exam.')
      return card
    })
  })
}
