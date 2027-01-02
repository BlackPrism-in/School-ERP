import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest, conflict } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { assertSchoolWide } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'
import { readAmount, readDay } from '../students/import-values.js'
import { isOldDue, latestEnrolment, OLD_DUES } from './bills.js'
import { startSeries } from './receipts.js'
import { lockEnrolments, saveOrPreview, untouched } from './rebuild.js'

/**
 * What families already owed when the school moved to EduNova, from its own
 * list. Each becomes an ordinary bill, so it is collected, receipted, chased
 * and shown to the parent like any other. No concession or late fine is worked
 * out on it: the amount is what the school's books say.
 *
 * As with students, the whole file is checked first and saved whole or not at
 * all. The same due cannot come in twice, and a file can be taken back.
 */

const text = (max: number) =>
  z.string().trim().max(max, `This is longer than ${max} letters.`).transform((v) => v || undefined).optional()
const rowSchema = z.object({
  admissionNo: text(40),
  name: text(160),
  amount: text(40),
  dueDate: text(40),
  title: text(80),
})
type Due = { line: number; admissionNo: string; name?: string; amount: string; dueDate: string; title: string }
type Student = { id: string; admission_no: string; name: string; enrolment_id: string | null; here: boolean }

const MAX_PROBLEMS = 1000
const TITLE = 'Old dues'
const key = (v: string) => v.trim().toLowerCase()
const words = (v: string) => key(v).split(/[^\p{L}\p{M}]+/u).filter(Boolean)
/** "Asha Roy" and "Roy, Asha Kumari" may be one person; "Asha Roy" and "Bina Roy" are not. */
const sameChild = (a: string, b: string) => {
  const [x, y] = [words(a), words(b)]
  return !x.length || !y.length || y.includes(x[0]!) || x.includes(y[0]!)
}

/** Made the first time it is needed. */
async function oldDuesHead(tx: Tx): Promise<string> {
  const find = () => tx<{ id: string }[]>`select id from fee_head where code = ${OLD_DUES} and deleted_at is null`
  const [had] = await find()
  if (had) return had.id
  // The school may have a fee type of its own by that name.
  for (const name of [TITLE, 'Old dues from before EduNova']) {
    await tx`
      insert into fee_head (tenant_id, name, code, is_recurring)
      values (app_current_tenant(), ${name}, ${OLD_DUES}, false) on conflict (tenant_id, name) do nothing
    `
    const [made] = await find()
    if (made) return made.id
  }
  throw conflict('Rename the fee type “Old dues from before EduNova” first.')
}

export async function oldDuesRoutes(app: FastifyInstance) {
  app.post('/fees/old-dues/import', { bodyLimit: 4 * 1024 * 1024 }, async (request) => {
    const principal = request.require('fee.configure')
    assertSchoolWide(principal.scope)
    const body = z
      .object({
        dryRun: z.boolean().default(true),
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(5000, 'A file can have up to 5,000 rows. Split it in two.'),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      const [session] = await tx<{ id: string }[]>`select id from academic_session where is_current limit 1`
      if (!session) throw badRequest('No current academic session.')

      const problems: { row: number; field: string; message: string }[] = []
      const warnings: { row: number; message: string }[] = []
      const dues: Due[] = []
      let nothingOwed = 0
      const shift = (years: number) => `${Number(today.slice(0, 4)) + years}${today.slice(4)}`

      // -------------------------------------------------------- each row alone
      body.rows.forEach((raw, index) => {
        const line = Number.isInteger(raw._line) ? (raw._line as number) : index + 2
        const say = (field: string, message: string) => problems.push({ row: line, field, message })
        const parsed = rowSchema.safeParse(raw)
        if (!parsed.success) {
          for (const issue of parsed.error.issues) say(String(issue.path[0] ?? '?'), issue.message)
          return
        }
        const row = parsed.data
        // The sum at the foot of the list is not a student.
        if (/^(grand |sub ?)?total\b/i.test(row.admissionNo ?? row.name ?? '')) return
        const money = readAmount(row.amount ?? '')
        if ('problem' in money) return say('amount', money.problem)
        if (!Number(money.amount)) { nothingOwed += 1; return }
        if (!row.admissionNo) return say('admissionNo', 'The admission number is missing.')
        if (money.advance) {
          warnings.push({ row: line, message: `${row.name ?? row.admissionNo} has paid ₹${money.amount} in advance. EduNova does not keep advances, so this row is left out.` })
          return
        }
        let dueDate = today
        if (row.dueDate) {
          const day = readDay(row.dueDate, '30/04/2026', () => 2000)
          if ('problem' in day) return say('dueDate', day.problem)
          if (day.date < shift(-10) || day.date > shift(1)) return say('dueDate', `${row.dueDate} is too far away. Check the year.`)
          dueDate = day.date
        }
        dues.push({ line, admissionNo: row.admissionNo, amount: money.amount, dueDate, title: row.title ?? TITLE, ...(row.name ? { name: row.name } : {}) })
      })

      // --------------------------------------------------- against the school
      const students = dues.length
        ? await tx<Student[]>`
            select st.id, st.admission_no, trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name,
                   e.id as enrolment_id, coalesce(en.status = 'enrolled' and ses.is_current, false) as here
              from student st
              left join lateral (${latestEnrolment(tx, tx`st.id`)}) e on true
              left join enrolment en on en.id = e.id
              left join academic_session ses on ses.id = en.session_id
             where st.deleted_at is null
          `
        : []
      const exact = new Map(students.map((s) => [key(s.admission_no), s]))
      // Excel turns 007 into 7. Used only when it can mean one student.
      const bare = new Map<string, Student | null>()
      const strip = (v: string) => key(v).replace(/^0+(?=.)/, '')
      for (const s of students) bare.set(strip(s.admission_no), bare.has(strip(s.admission_no)) ? null : s)

      const found: (Due & { enrolmentId: string })[] = []
      for (const due of dues) {
        const say = (field: string, message: string) => problems.push({ row: due.line, field, message })
        const student = exact.get(key(due.admissionNo)) ?? bare.get(strip(due.admissionNo))
        if (!student) { say('admissionNo', `There is no student with admission number ${due.admissionNo}.`); continue }
        if (!student.enrolment_id) { say('admissionNo', `${student.name} has never been in a class. Put them in one first.`); continue }
        if (due.name && !sameChild(due.name, student.name)) {
          warnings.push({ row: due.line, message: `${due.admissionNo} is ${student.name} here, but your file says ${due.name}. Check the number.` })
        }
        if (!student.here) warnings.push({ row: due.line, message: `${student.name} is not in a class this year. The bill is kept under their last class.` })
        found.push({ ...due, enrolmentId: student.enrolment_id })
      }

      // Held from here on, so two people with the same file cannot both save it.
      await lockEnrolments(tx, [...new Set(found.map((d) => d.enrolmentId))])
      const before = found.length
        ? await tx<{ enrolment_id: string; title: string; amount: string; on: string }[]>`
            select i.enrolment_id, lower(l.description) as title, to_char(i.net_amount, 'FM99,99,99,990.00') as amount, to_char(i.issue_date, 'DD/MM/YYYY') as on
              from invoice i join invoice_line l on l.invoice_id = i.id
             where ${isOldDue(tx)} and i.status <> 'cancelled' and i.enrolment_id = any(${found.map((d) => d.enrolmentId)}::uuid[])
          `
        : []
      const had = new Map(before.map((b) => [`${b.enrolment_id} ${b.title}`, b]))
      const seen = new Map<string, number>()
      for (const due of found) {
        const k = `${due.enrolmentId} ${key(due.title)}`
        const old = had.get(k)
        if (old) problems.push({ row: due.line, field: 'admissionNo', message: `“${due.title}” of ₹${old.amount} was already brought in for this student on ${old.on}.` })
        else if (seen.has(k)) problems.push({ row: due.line, field: 'admissionNo', message: `Row ${seen.get(k)} is the same student and the same due. Add the two together, or say what each is for.` })
        else seen.set(k, due.line)
      }

      const wrong = new Set(problems.map((p) => p.row)).size
      const [sum] = await tx<{ total: string }[]>`
        select coalesce(sum(a), 0)::numeric(14,2)::text as total from unnest(${found.map((d) => d.amount)}::numeric[]) a
      `
      problems.sort((a, b) => a.row - b.row)
      warnings.sort((a, b) => a.row - b.row)
      const answer = {
        dryRun: body.dryRun,
        imported: 0,
        summary: { totalRows: body.rows.length, validRows: found.length, problemRows: wrong },
        total: sum!.total,
        students: new Set(found.map((d) => d.enrolmentId)).size,
        nothingOwed,
        problems: problems.slice(0, MAX_PROBLEMS),
        truncatedProblems: Math.max(0, problems.length - MAX_PROBLEMS),
        warnings: warnings.slice(0, MAX_PROBLEMS),
      }
      if (problems.length || body.dryRun || !found.length) return answer

      // -------------------------------------------------------------- write
      const head = await oldDuesHead(tx)
      await startSeries(tx, 'invoice', session.id)
      const bills = tx.json(found.map((d, n) => ({ n, id: randomUUID(), enrolment: d.enrolmentId, due: d.dueDate, amount: d.amount, title: d.title })))
      const columns = tx`as b(n int, id uuid, enrolment uuid, due date, amount numeric, title text)`
      await tx`
        insert into invoice (id, tenant_id, session_id, enrolment_id, invoice_no, issue_date, due_date, gross_amount, status, created_by)
        select x.id, app_current_tenant(), ${session.id}::uuid, x.enrolment,
               next_document_number(app_current_tenant(), 'invoice', ${session.id}::text),
               ${today}::date, x.due, x.amount, 'issued', ${principal.user.userId}::uuid
          from (select * from jsonb_to_recordset(${bills}::jsonb) ${columns} order by n) x
      `
      await tx`
        insert into invoice_line (tenant_id, invoice_id, fee_head_id, description, gross_amount)
        select app_current_tenant(), b.id, ${head}::uuid, b.title, b.amount from jsonb_to_recordset(${bills}::jsonb) ${columns}
      `
      request.log.info({ imported: found.length, by: principal.user.userId }, 'old dues import committed')
      return { ...answer, imported: found.length }
    })
  })

  /** Each file brought in, newest first. One save is one moment, so that is its name. */
  app.get('/fees/old-dues', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => ({
      data: await tx<Record<string, unknown>[]>`
        select i.created_at::text as at, to_char(min(i.issue_date), 'YYYY-MM-DD') as on, u.display_name as by, count(*)::int as bills, sum(i.net_amount)::numeric(14,2)::text as total,
               coalesce(sum(b.paid_amount), 0)::numeric(14,2)::text as paid,
               count(*) filter (where ${untouched(tx)})::int as open
          from invoice i
          join invoice_balance b on b.invoice_id = i.id
          left join app_user u on u.id = i.created_by
         where ${isOldDue(tx)}
         group by i.created_at, u.display_name order by i.created_at desc
      `,
    }))
  })

  /** Takes back one old due, or everything one file brought in. What has been paid on stays. */
  app.post('/fees/old-dues/take-back', async (request) => {
    const principal = request.require('fee.configure')
    assertSchoolWide(principal.scope)
    const preview = z.object({ preview: z.enum(['true', 'false']).default('false') }).parse(request.query).preview === 'true'
    const body = z
      .object({
        at: z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d[\d.+:-]*$/).optional(),
        invoiceId: z.string().uuid().optional(),
        reason: preview ? z.string().trim().max(300).default('') : z.string().trim().min(3).max(300),
      })
      .refine((b) => Boolean(b.at) !== Boolean(b.invoiceId), 'Choose a file or a bill')
      .parse(request.body)

    return saveOrPreview(request, preview, async (tx) => {
      const chosen = await tx<{ id: string; enrolment_id: string }[]>`
        select i.id, i.enrolment_id from invoice i
         where ${isOldDue(tx)} and i.status <> 'cancelled'
           and ${body.at ? tx`i.created_at = ${body.at}::text::timestamptz` : tx`i.id = ${body.invoiceId!}`}
      `
      if (!chosen.length) throw badRequest('There is nothing left to take back.', 'not_billed')
      await lockEnrolments(tx, [...new Set(chosen.map((c) => c.enrolment_id))])
      const ids = chosen.map((c) => c.id)
      const gone = await tx<{ id: string; enrolment_id: string; amount: string }[]>`
        update invoice i
           set status = 'cancelled', cancelled_reason = ${body.reason}, cancelled_by = ${principal.user.userId}, cancelled_at = now()
         where i.id = any(${ids}::uuid[]) and ${untouched(tx)}
        returning i.id, i.enrolment_id, i.net_amount::text as amount
      `
      const kept = await tx<{ name: string }[]>`
        select distinct trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name
          from invoice i join enrolment e on e.id = i.enrolment_id join student st on st.id = e.student_id
         where i.id = any(${ids}::uuid[]) and i.status <> 'cancelled' order by name
      `
      const [sum] = await tx<{ amount: string }[]>`
        select coalesce(sum(a), 0)::numeric(14,2)::text as amount from unnest(${gone.map((g) => g.amount)}::numeric[]) a
      `
      return { students: new Set(gone.map((g) => g.enrolment_id)).size, bills: gone.length, amount: sum!.amount, kept: kept.map((k) => k.name) }
    })
  })
}
