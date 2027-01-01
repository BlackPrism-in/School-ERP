import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { assertSchoolWide, assertStudentInScope } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'
import { schoolDate, schoolToday } from '../../lib/school-day.js'
import { alertFamilies } from '../alerts/alerts.js'
import { billJoins, billTitle, latestEnrolment } from './bills.js'
import { nextNumber, recordPayment, refreshInvoiceStatuses, startSeries } from './receipts.js'

/**
 * Fees. The module where a bug costs a school real money and real trust.
 *
 * Everything monetary is `numeric(12,2)` end to end and handled as a **string**
 * in JavaScript — never parsed to a float. `0.1 + 0.2` is not `0.3`, and a
 * rounding error spread across 1,200 termly invoices is a reconciliation
 * nightmare nobody can unpick afterwards. Arithmetic happens in Postgres.
 *
 * The database already guarantees the hard parts (migration 0006): receipts
 * are gapless, payments are immutable, and the outstanding balance is a view
 * derived from allocations rather than a stored number that can drift.
 */

const money = z
  .union([z.number(), z.string()])
  .transform((v) => String(v))
  .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), 'Must be an amount with at most two decimal places')

const planItems = z.array(z.object({ feeHeadId: z.string().uuid(), amount: money })).min(1).max(50)
  .refine((items) => new Set(items.map((i) => i.feeHeadId)).size === items.length, 'The same fee is there twice')
const planName = { name: z.string().trim().min(1).max(120), classLevelId: z.string().uuid().optional() }

/** One payment, or up to twelve, each with its own due date and amounts. */
const planBody = z.union([
  z.object({
    ...planName,
    instalments: z
      .array(z.object({ name: z.string().trim().min(1).max(60), dueDate: z.string().date(), items: planItems }))
      .min(1)
      .max(12)
      .refine((list) => list.every((p, n) => n === 0 || p.dueDate > list[n - 1]!.dueDate), 'Each payment must be due after the one before it'),
  }),
  z.object({ ...planName, items: planItems, dueDate: z.string().date() }),
])

/** An online payment was collected by nobody: the parent paid it themselves. */
const collectedBy = (tx: Tx) => tx`
  case when exists (select 1 from online_payment op where op.payment_id = p.id) then 'Paid online'
       else u.display_name end`

export async function feeRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ fee heads

  app.get('/fees/heads', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select id, name, code, is_recurring as "isRecurring", sort_order as "sortOrder"
          from fee_head where deleted_at is null order by sort_order, name
      `
      return { data: rows }
    })
  })

  app.post('/fees/heads', async (request, reply) => {
    request.require('fee.configure')
    const body = z
      .object({
        name: z.string().trim().min(1).max(80),
        code: z.string().trim().max(20).optional(),
        isRecurring: z.boolean().default(true),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const existing = await tx`select 1 from fee_head where name = ${body.name} and deleted_at is null`
      if (existing.length) throw conflict(`A fee head called “${body.name}” already exists.`)

      const rows = await tx<{ id: string }[]>`
        insert into fee_head (tenant_id, name, code, is_recurring)
        values (app_current_tenant(), ${body.name}, ${body.code ?? null}, ${body.isRecurring})
        returning id
      `
      reply.code(201)
      return { id: rows[0]!.id }
    })
  })

  // ------------------------------------------------------- fee structures

  app.get('/fees/structures', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select fs.id, fs.name, fs.status, fs.class_level_id as "classLevelId",
               cl.name as "className",
               -- Separate subqueries: joining items and students together
               -- would count every fee once per student billed.
               (select to_char(min(fi.due_date), 'YYYY-MM-DD') from fee_instalment fi
                 where fi.fee_structure_id = fs.id) as "dueDate",
               coalesce((select sum(i.amount) from fee_structure_item i
                          where i.fee_structure_id = fs.id), 0)::text as "totalAmount",
               (select count(*) from fee_assignment fa
                 where fa.fee_structure_id = fs.id) as "assignedCount",
               coalesce((select json_agg(json_build_object('name', h.name, 'amount', h.amount::text)
                                         order by h.amount desc, h.name)
                           from (select fh.name, sum(i.amount) as amount
                                   from fee_structure_item i join fee_head fh on fh.id = i.fee_head_id
                                  where i.fee_structure_id = fs.id group by fh.id, fh.name) h), '[]'::json) as items,
               coalesce((select json_agg(json_build_object(
                                  'name', fi.name, 'dueDate', to_char(fi.due_date, 'YYYY-MM-DD'),
                                  'amount', (select coalesce(sum(i.amount), 0)::text from fee_structure_item i
                                              where i.fee_instalment_id = fi.id)) order by fi.sequence)
                           from fee_instalment fi where fi.fee_structure_id = fs.id), '[]'::json) as instalments
          from fee_structure fs
          left join class_level cl on cl.id = fs.class_level_id
          join academic_session s on s.id = fs.session_id and s.is_current
         order by cl.sort_order nulls first, fs.name
      `
      return { data: rows.map((r) => ({ ...r, assignedCount: Number(r.assignedCount) })) }
    })
  })

  app.post('/fees/structures', async (request, reply) => {
    request.require('fee.configure')
    const body = planBody.parse(request.body)
    const instalments = 'instalments' in body
      ? body.instalments
      : [{ name: 'Full payment', dueDate: body.dueDate, items: body.items }]

    return request.tx(async (tx) => {
      const [session] = await tx<{ id: string }[]>`
        select id from academic_session where is_current limit 1
      `
      if (!session) throw badRequest('No current academic session.')

      const taken = await tx`select 1 from fee_structure where session_id = ${session.id} and name = ${body.name}`
      if (taken.length) throw conflict(`There is already a plan called “${body.name}” this year.`)

      const [structure] = await tx<{ id: string }[]>`
        insert into fee_structure (tenant_id, session_id, class_level_id, name, status)
        values (app_current_tenant(), ${session.id}, ${body.classLevelId ?? null}, ${body.name}, 'published')
        returning id
      `

      for (const [n, part] of instalments.entries()) {
        const [instalment] = await tx<{ id: string }[]>`
          insert into fee_instalment (tenant_id, fee_structure_id, name, due_date, sequence)
          values (app_current_tenant(), ${structure!.id}, ${part.name}, ${part.dueDate}, ${n + 1})
          returning id
        `
        await Promise.all(part.items.map((item) => tx`
          insert into fee_structure_item (tenant_id, fee_structure_id, fee_instalment_id,
                                          fee_head_id, amount)
          values (app_current_tenant(), ${structure!.id}, ${instalment!.id},
                  ${item.feeHeadId}, ${item.amount}::numeric)
        `))
      }

      reply.code(201)
      return { id: structure!.id }
    })
  })

  /**
   * Billing a class: one invoice per student for each instalment, each with
   * its own due date. Concessions are applied now and recorded per line, so a
   * parent's bill shows what was discounted rather than just a smaller number.
   * Whole-class statements, because a class of 40 paying monthly is 480 bills.
   */
  app.post('/fees/assign', async (request, reply) => {
    const principal = request.require('fee.configure')
    const body = z
      .object({ sectionId: z.string().uuid(), feeStructureId: z.string().uuid() })
      .parse(request.body)

    return request.tx(async (tx) => {
      const [structure] = await tx<{ id: string; session_id: string; class_level_id: string | null }[]>`
        select id, session_id, class_level_id from fee_structure where id = ${body.feeStructureId}
      `
      if (!structure) throw notFound('No such fee structure.')

      const [section] = await tx<{ session_id: string; class_level_id: string }[]>`
        select session_id, class_level_id from section
         where id = ${body.sectionId} and deleted_at is null
      `
      if (!section) throw notFound('No such section.')
      if (structure.class_level_id && structure.class_level_id !== section.class_level_id) {
        throw badRequest('That fee plan is for a different class.')
      }
      if (structure.session_id !== section.session_id) {
        throw badRequest('That fee plan is for a different school year.')
      }

      const [count] = await tx<{ n: number }[]>`
        select count(*)::int as n from enrolment where section_id = ${body.sectionId} and status = 'enrolled'
      `
      const students = count!.n
      if (!students) throw badRequest('That section has no enrolled students.')

      // Whoever already has this plan is left out, even if two people press
      // the button together.
      const billed = (await tx<{ id: string }[]>`
        insert into fee_assignment (tenant_id, enrolment_id, fee_structure_id, assigned_by)
        select app_current_tenant(), e.id, ${structure.id}::uuid, ${principal.user.userId}::uuid
          from enrolment e where e.section_id = ${body.sectionId} and e.status = 'enrolled'
        on conflict (enrolment_id, fee_structure_id) do nothing
        returning enrolment_id as id
      `).map((r) => r.id)

      if (billed.length) {
        await startSeries(tx, 'invoice', structure.session_id)
        const invoices = (await tx<{ id: string }[]>`
          insert into invoice (tenant_id, session_id, enrolment_id, fee_instalment_id, invoice_no,
                               issue_date, due_date, status, created_by,
                               fine_type, fine_value, fine_max, fine_grace_days)
          select app_current_tenant(), ${structure.session_id}::uuid, x.enrolment_id, x.instalment_id,
                 next_document_number(app_current_tenant(), 'invoice', ${structure.session_id}::text),
                 ${schoolDate(tx)}, x.due_date, 'issued', ${principal.user.userId}::uuid,
                 r.charge_type, r.charge_value, r.max_amount, r.grace_days
            from (select e.id as enrolment_id, fi.id as instalment_id, fi.due_date
                    from enrolment e
                    join fee_instalment fi on fi.fee_structure_id = ${structure.id}
                   where e.id in ${tx(billed)}
                   order by e.roll_no, e.id, fi.sequence) x
            left join fine_rule r on r.fee_head_id is null and r.is_active
          returning id
        `).map((r) => r.id)

        // Lines first, then the header totals are summed from them, so a
        // header can never disagree with its own lines. A fixed concession is
        // one amount for the year: it comes off the first instalments until
        // it is used up, not off every one of them.
        await tx`
          with item as (
            select i.id as invoice_id, i.enrolment_id, fsi.fee_head_id, fh.name, fsi.amount,
                   sum(fsi.amount) over (partition by i.enrolment_id, fsi.fee_head_id order by fi.sequence) as so_far
              from invoice i
              join fee_instalment fi on fi.id = i.fee_instalment_id
              join fee_structure_item fsi on fsi.fee_instalment_id = fi.id
              join fee_head fh on fh.id = fsi.fee_head_id
             where i.id in ${tx(invoices)}
          )
          insert into invoice_line (tenant_id, invoice_id, fee_head_id, description,
                                    gross_amount, concession_amount, fine_amount)
          select app_current_tenant(), item.invoice_id, item.fee_head_id, item.name, item.amount,
                 -- No "else" for the fixed kind: least() skips nulls, so a
                 -- student with no concession would be let off the whole fee.
                 case c.discount_type
                   when 'percent' then round(item.amount * least(c.value, 100) / 100, 2)
                   when 'fixed' then least(c.value, item.so_far) - least(c.value, item.so_far - item.amount)
                   else 0 end,
                 0
            from item
            left join lateral (
              select c.discount_type, c.value
                from student_concession sc
                join concession c on c.id = sc.concession_id and c.is_active
               where sc.enrolment_id = item.enrolment_id
                 and (sc.fee_head_id is null or sc.fee_head_id = item.fee_head_id)
               order by sc.fee_head_id nulls last
               limit 1
            ) c on true
        `
        await tx`
          update invoice i
             set gross_amount = t.gross, concession_amount = t.concession
            from (select invoice_id, sum(gross_amount) as gross, sum(concession_amount) as concession
                    from invoice_line where invoice_id in ${tx(invoices)} group by invoice_id) t
           where i.id = t.invoice_id
        `
        // A full concession leaves nothing to pay.
        await refreshInvoiceStatuses(tx, { invoiceIds: invoices })
      }
      await alertFamilies(tx, billed, 'fee_due', {}, `bill:${structure.id}`)

      reply.code(201)
      return { created: billed.length, skipped: students - billed.length }
    })
  })

  // --------------------------------------------------------- student view

  app.get('/fees/student/:studentId', async (request) => {
    const principal = request.require('fee.read')
    const { studentId } = z.object({ studentId: z.string().uuid() }).parse(request.params)

    return request.tx(async (tx) => {
      await assertStudentInScope(tx, principal.scope, studentId)

      const [student] = await tx<Record<string, unknown>[]>`
        select trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name,
               st.admission_no as "admissionNo", st.fee_reminders as "reminders",
               cl.name as "className", sec.name as "sectionName"
          from student st
          left join lateral (${latestEnrolment(tx, tx`st.id`)}) e on true
          left join class_level cl on cl.id = e.class_level_id
          left join section sec on sec.id = e.section_id
         where st.id = ${studentId}
      `

      const invoices = await tx<Record<string, unknown>[]>`
        select i.id, i.invoice_no as "invoiceNo", ${billTitle(tx)} as title,
               to_char(i.issue_date, 'YYYY-MM-DD') as "issueDate",
               to_char(i.due_date, 'YYYY-MM-DD') as "dueDate", i.status,
               b.balance_amount > 0 and i.due_date < ${schoolDate(tx)} as late,
               i.gross_amount::text as "grossAmount",
               i.concession_amount::text as "concessionAmount",
               b.fine_amount::text as "fineAmount",
               b.fine_growing as "fineGrowing",
               least(b.fine_amount, b.balance_amount)::text as "fineToPay",
               b.waived_amount::text as "waivedAmount",
               (select json_agg(json_build_object('amount', fw.amount::text, 'reason', fw.reason,
                                                  'on', to_char(fw.waived_on, 'YYYY-MM-DD'), 'by', wu.display_name,
                                                  'stopsFine', fw.stops_fine) order by fw.created_at)
                  from fine_waiver fw left join app_user wu on wu.id = fw.waived_by
                 where fw.invoice_id = i.id) as waivers,
               b.net_amount::text as "netAmount",
               b.paid_amount::text as "paidAmount",
               b.balance_amount::text as "balanceAmount"
          from invoice i
          join invoice_balance b on b.invoice_id = i.id
          join enrolment e on e.id = i.enrolment_id
          ${billJoins(tx)}
         where e.student_id = ${studentId}
         order by i.due_date, i.invoice_no
      `

      const payments = await tx<Record<string, unknown>[]>`
        select p.id, p.receipt_no as "receiptNo", p.paid_on as "paidOn",
               p.amount::text as amount, p.method, p.reference_no as "referenceNo",
               p.status, ${collectedBy(tx)} as "collectedBy",
               pr.reason as "reversalReason"
          from payment p
          join enrolment e on e.id = p.enrolment_id
          left join app_user u on u.id = p.collected_by
          left join payment_reversal pr on pr.payment_id = p.id
         where e.student_id = ${studentId}
         order by p.paid_on desc, p.created_at desc
      `

      const [totals] = await tx<{ billed: string; paid: string; outstanding: string }[]>`
        select coalesce(sum(b.net_amount), 0)::text as billed,
               coalesce(sum(b.paid_amount), 0)::text as paid,
               coalesce(sum(b.balance_amount), 0)::text as outstanding
          from invoice_balance b
          join enrolment e on e.id = b.enrolment_id
         where e.student_id = ${studentId}
      `

      return { student, invoices, payments, totals }
    })
  })

  /**
   * POST /fees/collect — take a payment.
   *
   * Allocation is oldest-invoice-first, which is what a school office does by
   * hand and what a parent expects. Overpayment is refused rather than
   * silently held as a credit: an unexplained credit balance is how fee
   * reconciliation goes wrong.
   */
  app.post('/fees/collect', async (request, reply) => {
    const principal = request.require('fee.collect')
    const body = z
      .object({
        studentId: z.string().uuid(),
        amount: money,
        method: z.enum(['cash', 'upi', 'card', 'cheque', 'bank_transfer', 'online']),
        referenceNo: z.string().trim().max(80).optional(),
        paidOn: z.string().date().optional(),
        notes: z.string().trim().max(300).optional(),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      await assertStudentInScope(tx, principal.scope, body.studentId)

      // Money still owed is taken even from a child who has left. The receipt
      // belongs to the year it is written in.
      const [enrolment] = await tx<{ id: string; session_id: string | null }[]>`
        select e.id, (select id from academic_session where is_current limit 1) as session_id
          from (${latestEnrolment(tx, tx`${body.studentId}::uuid`)}) e
      `
      if (!enrolment?.session_id) throw badRequest('That student has never been in a class.')

      const taken = await recordPayment(tx, {
        enrolmentId: enrolment.id,
        sessionId: enrolment.session_id,
        amount: body.amount,
        method: body.method,
        referenceNo: body.referenceNo ?? null,
        notes: body.notes ?? null,
        paidOn: body.paidOn ?? (await schoolToday(tx)),
        collectedBy: principal.user.userId,
      })
      await alertFamilies(tx, [enrolment.id], 'fee_received', { amount: body.amount, receiptNo: taken.receiptNo }, `receipt:${taken.paymentId}`)

      reply.code(201)
      return { paymentId: taken.paymentId, receiptNo: taken.receiptNo, allocations: taken.allocations }
    })
  })

  /**
   * Reversal, never deletion. The original receipt stays exactly as issued —
   * a parent may be holding a printout of it, and the database blocks any
   * other change anyway.
   */
  app.post('/fees/payments/:id/reverse', async (request) => {
    const principal = request.require('fee.reverse')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(3).max(300) }).parse(request.body)

    return request.tx(async (tx) => {
      const [payment] = await tx<{ id: string; status: string; session_id: string; enrolment_id: string }[]>`
        select id, status, session_id, enrolment_id from payment where id = ${id}
      `
      if (!payment) throw notFound('No such payment.')
      if (payment.status === 'reversed') throw conflict('That payment is already reversed.', 'already_reversed')

      // Its own series, not the receipt series. Sharing the 'receipt' scope
      // would hand the reversal an RCT/ number — indistinguishable from a
      // collection in the ledger, and it would consume numbers from the
      // receipt run so an auditor sees unexplained gaps.
      const reversalNo = await nextNumber(tx, 'reversal', payment.session_id)

      await tx`update payment set status = 'reversed' where id = ${id}`
      await tx`
        insert into payment_reversal (tenant_id, payment_id, reversal_receipt_no, reason, reversed_by)
        values (app_current_tenant(), ${id}, ${reversalNo}, ${body.reason}, ${principal.user.userId})
      `

      await refreshInvoiceStatuses(tx, { enrolmentId: payment.enrolment_id })

      return { id, reversalReceiptNo: reversalNo }
    })
  })

  /** The office's end-of-day cash-up. */
  app.get('/fees/daybook', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    const query = z
      .object({ date: z.string().date().optional() })
      .parse(request.query)

    return request.tx(async (tx) => {
      const date = query.date ?? (await schoolToday(tx))
      const [rows, byMethod, [total]] = await Promise.all([
        tx<Record<string, unknown>[]>`
        select p.receipt_no as "receiptNo", p.amount::text as amount, p.method, p.status,
               trim(st.first_name || ' ' || coalesce(st.last_name, '')) as "studentName",
               st.admission_no as "admissionNo", ${collectedBy(tx)} as "collectedBy"
          from payment p
          join enrolment e on e.id = p.enrolment_id
          join student st on st.id = e.student_id
          left join app_user u on u.id = p.collected_by
         where p.paid_on = ${date}
         order by p.created_at
      `,
        tx<{ method: string; total: string; count: string }[]>`
        select method, sum(amount)::text as total, count(*) as count
          from payment
         where paid_on = ${date} and status = 'completed'
         group by method order by method
      `,
        tx<{ collected: string; reversed: string }[]>`
        select coalesce(sum(amount) filter (where status = 'completed'), 0)::text as collected,
               coalesce(sum(amount) filter (where status = 'reversed'), 0)::text as reversed
          from payment where paid_on = ${date}
      `,
      ])

      return {
        date,
        payments: rows,
        byMethod: byMethod.map((m) => ({ ...m, count: Number(m.count) })),
        totals: total,
      }
    })
  })
}
