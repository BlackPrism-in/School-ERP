import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { assertSchoolWide } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'
import { lockEnrolments, measured, rebuildBills, saveOrPreview, untouched } from './rebuild.js'

/** A fee plan: writing one, correcting one, and taking its bills back. */

export const money = z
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
type Plan = z.infer<typeof planBody>
const paymentsOf = (body: Plan) =>
  'instalments' in body ? body.instalments : [{ name: 'Full payment', dueDate: body.dueDate, items: body.items }]

/** Writes the payments in order, over whatever was there. Untouched rows are left alone. */
async function savePayments(tx: Tx, planId: string, payments: ReturnType<typeof paymentsOf>): Promise<void> {
  await tx`delete from fee_instalment where fee_structure_id = ${planId} and sequence > ${payments.length}`
  for (const [n, part] of payments.entries()) {
    await tx`
      insert into fee_instalment (tenant_id, fee_structure_id, name, due_date, sequence)
      values (app_current_tenant(), ${planId}, ${part.name}, ${part.dueDate}, ${n + 1})
      on conflict (fee_structure_id, sequence) do update set name = excluded.name, due_date = excluded.due_date
       where (fee_instalment.name, fee_instalment.due_date) is distinct from (excluded.name, excluded.due_date)
    `
    const [instalment] = await tx<{ id: string }[]>`
      select id from fee_instalment where fee_structure_id = ${planId} and sequence = ${n + 1}
    `
    await tx`
      delete from fee_structure_item where fee_instalment_id = ${instalment!.id}
         and fee_head_id <> all(${part.items.map((i) => i.feeHeadId)}::uuid[])
    `
    await Promise.all(part.items.map((item) => tx`
      insert into fee_structure_item (tenant_id, fee_structure_id, fee_instalment_id, fee_head_id, amount)
      values (app_current_tenant(), ${planId}, ${instalment!.id}, ${item.feeHeadId}, ${item.amount}::numeric)
      on conflict (fee_structure_id, fee_instalment_id, fee_head_id) do update set amount = excluded.amount
       where fee_structure_item.amount <> excluded.amount
    `))
  }
}

/** This year's plan, held so nobody bills it or changes it meanwhile. */
export async function lockPlan(tx: Tx, id: string) {
  const [plan] = await tx<{ id: string; name: string; session_id: string; class_level_id: string | null; is_current: boolean }[]>`
    select fs.id, fs.name, fs.session_id, fs.class_level_id, s.is_current
      from fee_structure fs join academic_session s on s.id = fs.session_id
     where fs.id = ${id} for update of fs
  `
  if (!plan) throw notFound('No such fee plan.')
  return plan
}
const billedFor = async (tx: Tx, planId: string) =>
  (await tx<{ id: string }[]>`select enrolment_id as id from fee_assignment where fee_structure_id = ${planId}`).map((r) => r.id)

const params = z.object({ id: z.string().uuid() })
const previewing = z.object({ preview: z.enum(['true', 'false']).default('false').transform((v) => v === 'true') })

export async function planRoutes(app: FastifyInstance) {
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
                                              where i.fee_instalment_id = fi.id),
                                  'items', (select coalesce(json_agg(json_build_object('feeHeadId', i.fee_head_id, 'amount', i.amount::text)
                                                                     order by i.amount desc, i.fee_head_id), '[]'::json)
                                              from fee_structure_item i where i.fee_instalment_id = fi.id)) order by fi.sequence)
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
      await savePayments(tx, structure!.id, paymentsOf(body))
      reply.code(201)
      return { id: structure!.id }
    })
  })

  /**
   * Corrects a plan. Bills already sent follow it if nothing has been paid on
   * them. Once anyone is billed, the class and the number of payments stay:
   * those would mean different bills, not corrected ones.
   */
  app.put('/fees/structures/:id', async (request) => {
    assertSchoolWide(request.require('fee.configure').scope)
    const { id } = params.parse(request.params)
    const { preview } = previewing.parse(request.query)
    const body = planBody.parse(request.body)
    return saveOrPreview(request, preview, async (tx) => {
      const plan = await lockPlan(tx, id)
      if (!plan.is_current) throw badRequest('That plan is from a year that is over.')
      const payments = paymentsOf(body)
      const billed = await billedFor(tx, id)
      if (billed.length) {
        const [had] = await tx<{ n: number }[]>`select count(*)::int as n from fee_instalment where fee_structure_id = ${id}`
        if (had!.n !== payments.length || (body.classLevelId ?? null) !== plan.class_level_id) {
          throw conflict('Students are already billed for this plan, so its class and number of payments cannot change. Take the bills back first.', 'plan_billed')
        }
      }
      const taken = await tx`select 1 from fee_structure where session_id = ${plan.session_id} and name = ${body.name} and id <> ${id}`
      if (taken.length) throw conflict(`There is already a plan called “${body.name}” this year.`)

      await lockEnrolments(tx, billed)
      const effect = await measured(tx, billed, async () => {
        await tx`
          update fee_structure set name = ${body.name}, class_level_id = ${body.classLevelId ?? null}
           where id = ${id} and (name, class_level_id) is distinct from (${body.name}::text, ${body.classLevelId ?? null}::uuid)
        `
        await savePayments(tx, id, payments)
        await rebuildBills(tx, billed)
      })
      const [kept] = await tx<{ n: number }[]>`
        select count(*)::int as n from invoice i join fee_instalment fi on fi.id = i.fee_instalment_id
         where fi.fee_structure_id = ${id} and i.status <> 'cancelled' and not (${untouched(tx)})
      `
      return { ...effect, paidBills: kept!.n }
    })
  })

  /**
   * Takes back bills sent by mistake, for a class or one student. A student
   * who has paid anything on this plan keeps all of it, and is named.
   */
  app.post('/fees/structures/:id/take-back', async (request) => {
    const principal = request.require('fee.configure')
    assertSchoolWide(principal.scope)
    const { id } = params.parse(request.params)
    const { preview } = previewing.parse(request.query)
    const body = z
      .object({
        sectionId: z.string().uuid().optional(),
        studentId: z.string().uuid().optional(),
        reason: preview ? z.string().trim().max(300).default('') : z.string().trim().min(3).max(300),
      })
      .refine((b) => Boolean(b.sectionId) !== Boolean(b.studentId), 'Choose a class or a student')
      .parse(request.body)

    return saveOrPreview(request, preview, async (tx) => {
      await lockPlan(tx, id)
      const chosen = (await tx<{ id: string }[]>`
        select e.id from fee_assignment fa join enrolment e on e.id = fa.enrolment_id
         where fa.fee_structure_id = ${id}
           and ${body.sectionId ? tx`e.section_id = ${body.sectionId}` : tx`e.student_id = ${body.studentId!}`}
      `).map((r) => r.id)
      if (!chosen.length) throw badRequest('Nobody there has been billed for this plan.', 'not_billed')
      await lockEnrolments(tx, chosen)

      const paying = await tx<{ id: string; name: string }[]>`
        select e.id, trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name
          from enrolment e join student st on st.id = e.student_id
         where e.id = any(${chosen}::uuid[])
           and exists (select 1 from invoice i join fee_instalment fi on fi.id = i.fee_instalment_id
                        where i.enrolment_id = e.id and fi.fee_structure_id = ${id} and i.status <> 'cancelled' and not (${untouched(tx)}))
         order by e.roll_no, name
      `
      const free = chosen.filter((e) => !paying.some((p) => p.id === e))
      // A fixed concession these bills were using moves on to the others, so
      // what is taken back is counted on its own.
      const gone = await tx<{ amount: string }[]>`
        update invoice i
           set status = 'cancelled', cancelled_reason = ${body.reason}, cancelled_by = ${principal.user.userId}, cancelled_at = now()
          from fee_instalment fi
         where fi.id = i.fee_instalment_id and fi.fee_structure_id = ${id}
           and i.enrolment_id = any(${free}::uuid[]) and i.status <> 'cancelled'
        returning i.net_amount::text as amount
      `
      await tx`delete from fee_assignment where fee_structure_id = ${id} and enrolment_id = any(${free}::uuid[])`
      // "A new bill" must not reach a phone after the bill is gone.
      await tx`
        delete from alert where outcome is null and attempts = 0 and kind = 'fee_due'
           and dedupe_key = any(${free.map((e) => `bill:${id}:${e}`)}::text[])
      `
      await rebuildBills(tx, free)
      const [sum] = await tx<{ amount: string }[]>`
        select coalesce(sum(a), 0)::numeric(14,2)::text as amount from unnest(${gone.map((g) => g.amount)}::numeric[]) a
      `
      return { students: free.length, bills: gone.length, amount: sum!.amount, kept: paying.map((p) => p.name) }
    })
  })

  app.delete('/fees/structures/:id', async (request) => {
    assertSchoolWide(request.require('fee.configure').scope)
    const { id } = params.parse(request.params)
    return request.tx(async (tx) => {
      await lockPlan(tx, id)
      if ((await billedFor(tx, id)).length) throw conflict('Students are billed for this plan. Take the bills back first.', 'plan_billed')
      await tx`delete from fee_structure where id = ${id}`
      return { ok: true }
    })
  })
}
