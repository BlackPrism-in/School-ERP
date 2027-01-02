import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { assertSchoolWide } from '../../rbac/scope.js'
import { classKey, readAmount, readDay } from '../students/import-values.js'
import { OLD_DUES } from './bills.js'

/**
 * The school's fee chart, as it is kept: a row for each class, a column for
 * each fee. Several rows for one class are its payments through the year.
 *
 * The whole chart is checked first and saved whole or not at all. Nobody is
 * billed by it: that stays a separate step, class by class.
 */

const text = (max: number) =>
  z.string().trim().max(max, `This is longer than ${max} letters.`).transform((v) => v || undefined).optional()
const rowSchema = z.object({
  plan: text(120),
  className: text(60),
  payment: text(60),
  dueDate: text(40),
  fees: z.record(z.string().trim().min(1).max(80, 'The name of a fee can have up to 80 letters.'), z.string().max(40, 'This is longer than 40 letters.')),
})
type Payment = { line: number; name?: string; dueDate: string; items: { fee: string; amount: string }[] }
type Plan = { name?: string; classId: string | null; className: string | null; order: number; payments: Payment[] }

const MAX_PROBLEMS = 1000
const MAX_PAYMENTS = 12
const key = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ')
const ANY = /^(any|all|every)( class(es)?)?$/

export async function planImportRoutes(app: FastifyInstance) {
  app.post('/fees/structures/import', { bodyLimit: 2 * 1024 * 1024 }, async (request) => {
    const principal = request.require('fee.configure')
    assertSchoolWide(principal.scope)
    const body = z
      .object({
        dryRun: z.boolean().default(true),
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(500, 'A fee chart can have up to 500 rows. Split it in two.'),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      // Held, so the same chart sent twice at once is not saved twice.
      const [session] = await tx<{ id: string; name: string; from: string; to: string }[]>`
        select id, name, to_char(start_date - 180, 'YYYY-MM-DD') as from, to_char(end_date + 90, 'YYYY-MM-DD') as to
          from academic_session where is_current limit 1 for no key update
      `
      if (!session) throw badRequest('No current academic session.')
      const classes = await tx<{ id: string; name: string }[]>`select id, name from class_level order by sort_order, name`
      const heads = await tx<{ id: string; name: string; code: string | null }[]>`select id, name, code from fee_head where deleted_at is null`
      const taken = new Set((await tx<{ name: string }[]>`select name from fee_structure where session_id = ${session.id}`).map((p) => key(p.name)))

      const problems: { row: number; field: string; message: string }[] = []
      const plans = new Map<string, Plan>()
      const fees = new Map(heads.map((h) => [key(h.name), h]))
      const added = new Map<string, string>()

      // --------------------------------------------------------- each row
      body.rows.forEach((raw, index) => {
        const line = Number.isInteger(raw._line) ? (raw._line as number) : index + 2
        let fine = true
        const say = (field: string, message: string) => { fine = false; problems.push({ row: line, field, message }) }
        const parsed = rowSchema.safeParse(raw)
        if (!parsed.success) {
          for (const issue of parsed.error.issues) say(String(issue.path[1] ?? issue.path[0] ?? '?'), issue.message)
          return
        }
        const row = parsed.data
        if (/^(grand |sub ?)?total\b/i.test(row.className ?? row.plan ?? '')) return

        const items: Payment['items'] = []
        for (const [fee, value] of Object.entries(row.fees)) {
          const money = readAmount(value)
          if ('problem' in money) { say(fee, money.problem); continue }
          if (money.advance) { say(fee, `${value.trim()} is less than nothing. A concession is given to a student, not put in a plan.`); continue }
          if (!Number(money.amount)) continue
          if (fees.get(key(fee))?.code === OLD_DUES) { say(fee, 'Old dues are not part of a fee plan. Bring them in on their own.'); continue }
          items.push({ fee, amount: money.amount })
        }
        // A heading inside the list, such as "Primary section".
        if (fine && !items.length && !row.dueDate && !(row.className && row.plan)) return
        if (!items.length && fine) say('amount', 'There is no amount in this row.')

        let level: { id: string; name: string; order: number } | null = null
        if (!row.className && !row.plan) say('className', 'Say which class this is for, or give the plan a name.')
        else if (row.className && !ANY.test(key(row.className))) {
          const exact = classes.findIndex((c) => key(c.name) === key(row.className!))
          const at = exact >= 0 ? exact : classes.findIndex((c) => classKey(c.name) === classKey(row.className!))
          if (at < 0) say('className', `There is no class called “${row.className}”. Use one row for each class.`)
          else level = { ...classes[at]!, order: at }
        }

        let dueDate = ''
        if (!row.dueDate) say('dueDate', 'The due date is missing.')
        else {
          const day = readDay(row.dueDate, '10/04/2027', () => 2000)
          if ('problem' in day) say('dueDate', day.problem)
          else if (day.date < session.from || day.date > session.to) say('dueDate', `${row.dueDate} is too far from the school year ${session.name}. Check the year.`)
          else dueDate = day.date
        }
        if (!fine) return

        const k = `${key(row.plan ?? '')}|${level?.id ?? ''}`
        const plan = plans.get(k) ?? { ...(row.plan ? { name: row.plan } : {}), classId: level?.id ?? null, className: level?.name ?? null, order: level?.order ?? -1, payments: [] }
        plans.set(k, plan)
        const same = plan.payments.find((p) => p.dueDate === dueDate)
        if (same) return say('dueDate', `Row ${same.line} is for the same class and the same day. Put both in one row.`)
        if (plan.payments.length === MAX_PAYMENTS) return say('className', `A plan can have up to ${MAX_PAYMENTS} payments.`)
        plan.payments.push({ line, dueDate, items, ...(row.payment ? { name: row.payment } : {}) })
      })

      // ------------------------------------------------------- their names
      const shared = new Map<string, number>()
      for (const p of plans.values()) if (p.name) shared.set(key(p.name), (shared.get(key(p.name)) ?? 0) + 1)
      const named = new Map<string, number>()
      const list = [...plans.values()].sort((a, b) => a.order - b.order).map((p) => {
        const payments = [...p.payments].sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        const line = Math.min(...payments.map((x) => x.line))
        // One name for the whole chart is still a plan for each class.
        const name = !p.name ? `${p.className} fees ${session.name}` : shared.get(key(p.name))! > 1 ? `${p.name}, ${p.className ?? 'any class'}` : p.name
        if (name.length > 120) problems.push({ row: line, field: 'plan', message: 'This name is too long. Use up to 120 letters with the class.' })
        else if (taken.has(key(name))) problems.push({ row: line, field: 'plan', message: `There is already a plan called “${name}” this year. Change that one, or remove it first.` })
        else if (named.has(key(name))) problems.push({ row: line, field: 'plan', message: `Row ${named.get(key(name))} makes a plan with the same name.` })
        named.set(key(name), line)
        return {
          id: randomUUID(), line, name, classId: p.classId, className: p.className,
          payments: payments.map((x, n) => ({ id: randomUUID(), sequence: n + 1, name: x.name ?? (payments.length === 1 ? 'Full payment' : `Payment ${n + 1}`), dueDate: x.dueDate, items: x.items })),
        }
      })

      // --------------------------------------------------- their fee types
      const items = list.flatMap((p) => p.payments.flatMap((x) => x.items.map((i) => {
        const k = key(i.fee)
        if (!fees.has(k)) { fees.set(k, { id: randomUUID(), name: i.fee, code: null }); added.set(k, i.fee) }
        return { plan: p.id, payment: x.id, head: fees.get(k)!.id, amount: i.amount }
      })))
      const totals = new Map(items.length
        ? (await tx<{ plan: string; total: string }[]>`
            select plan, sum(amount)::numeric(14,2)::text as total
              from jsonb_to_recordset(${tx.json(items)}::jsonb) as x(plan text, amount numeric) group by plan
          `).map((t) => [t.plan, t.total])
        : [])

      const wrong = new Set(problems.map((p) => p.row)).size
      problems.sort((a, b) => a.row - b.row)
      const answer = {
        dryRun: body.dryRun,
        imported: 0,
        summary: { totalRows: body.rows.length, validRows: list.length, problemRows: wrong },
        plans: list.map((p) => ({ name: p.name, className: p.className, total: totals.get(p.id) ?? '0.00', payments: p.payments.length, firstDue: p.payments[0]!.dueDate })),
        newFees: [...added.values()],
        problems: problems.slice(0, MAX_PROBLEMS),
        truncatedProblems: Math.max(0, problems.length - MAX_PROBLEMS),
        warnings: list.filter((p) => p.payments.some((x) => x.dueDate < today))
          .map((p) => ({ row: p.line, message: `${p.name} has a payment whose due date is over. Once a class is billed, it counts as late.` })),
      }
      if (problems.length || body.dryRun || !list.length) return answer

      // ------------------------------------------------------------ write
      if (added.size) {
        await tx`
          insert into fee_head (id, tenant_id, name)
          select h.id, app_current_tenant(), h.name
            from jsonb_to_recordset(${tx.json([...added].map(([k, name]) => ({ id: fees.get(k)!.id, name })))}::jsonb) as h(id uuid, name text)
        `
      }
      await tx`
        insert into fee_structure (id, tenant_id, session_id, class_level_id, name, status)
        select p.id, app_current_tenant(), ${session.id}::uuid, p.class, p.name, 'published'
          from jsonb_to_recordset(${tx.json(list.map((p) => ({ id: p.id, class: p.classId, name: p.name })))}::jsonb) as p(id uuid, class uuid, name text)
      `
      await tx`
        insert into fee_instalment (id, tenant_id, fee_structure_id, name, due_date, sequence)
        select x.id, app_current_tenant(), x.plan, x.name, x.due, x.sequence
          from jsonb_to_recordset(${tx.json(list.flatMap((p) => p.payments.map((x) => ({ id: x.id, plan: p.id, name: x.name, due: x.dueDate, sequence: x.sequence }))))}::jsonb)
            as x(id uuid, plan uuid, name text, due date, sequence int)
      `
      await tx`
        insert into fee_structure_item (tenant_id, fee_structure_id, fee_instalment_id, fee_head_id, amount)
        select app_current_tenant(), x.plan, x.payment, x.head, x.amount
          from jsonb_to_recordset(${tx.json(items)}::jsonb) as x(plan uuid, payment uuid, head uuid, amount numeric)
      `
      request.log.info({ imported: list.length, by: principal.user.userId }, 'fee plan import committed')
      return { ...answer, imported: list.length }
    })
  })
}
