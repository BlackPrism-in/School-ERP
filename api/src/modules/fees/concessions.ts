import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { assertSchoolWide, assertStudentInScope } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'
import { lockStudentFees } from './receipts.js'
import { measured, rebuildBills, saveOrPreview } from './rebuild.js'

/** Less to pay: the kinds a school gives, and who has one this year. */

const kind = z
  .object({
    name: z.string().trim().min(1).max(80),
    type: z.enum(['percent', 'fixed']),
    value: z.union([z.number(), z.string()]).transform(String)
      .refine((v) => /^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) > 0, 'Enter an amount above zero, with at most two decimal places'),
    offered: z.boolean().default(true),
  })
  .refine((k) => k.type !== 'percent' || Number(k.value) <= 100, { path: ['value'], message: 'A percentage can be at most 100' })

const studentParams = z.object({ studentId: z.string().uuid() })
const previewing = z.object({ preview: z.enum(['true', 'false']).default('false').transform((v) => v === 'true') })

/** What this student has this year, for the fee pages. */
export const concessionsOf = (tx: Tx, studentId: string) => tx<Record<string, unknown>[]>`
  select sc.id, c.name, c.discount_type as type, c.value::text as value, fh.name as "feeName",
         sc.reason, u.display_name as by, sc.approved_at as "givenAt"
    from student_concession sc
    join concession c on c.id = sc.concession_id
    join enrolment e on e.id = sc.enrolment_id
    join academic_session s on s.id = e.session_id and s.is_current
    left join fee_head fh on fh.id = sc.fee_head_id
    left join app_user u on u.id = sc.approved_by
   where e.student_id = ${studentId}
   order by fh.name nulls first, sc.approved_at
`

/** The student's place this year, with their money locked. */
async function thisYear(tx: Tx, studentId: string): Promise<string> {
  const [enrolment] = await tx<{ id: string }[]>`
    select e.id from enrolment e join academic_session s on s.id = e.session_id and s.is_current
     where e.student_id = ${studentId} and e.status = 'enrolled'
  `
  if (!enrolment) throw badRequest('That student is not in a class this year.')
  await lockStudentFees(tx, enrolment.id)
  return enrolment.id
}

/** Bills with money on them, which stay as they are. */
const paidBills = async (tx: Tx, enrolmentId: string) => {
  const [row] = await tx<{ n: number }[]>`
    select count(*)::int as n from invoice_balance where enrolment_id = ${enrolmentId} and paid_amount > 0
  `
  return row!.n
}

export async function concessionRoutes(app: FastifyInstance) {
  app.get('/fees/concessions', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => ({
      data: await tx<Record<string, unknown>[]>`
        select c.id, c.name, c.discount_type as type, c.value::text as value, c.is_active as offered,
               (select count(distinct sc.enrolment_id)::int from student_concession sc
                  join enrolment e on e.id = sc.enrolment_id
                  join academic_session s on s.id = e.session_id and s.is_current
                 where sc.concession_id = c.id) as students
          from concession c order by c.is_active desc, c.name
      `,
    }))
  })

  app.post('/fees/concessions', async (request, reply) => {
    assertSchoolWide(request.require('fee.configure').scope)
    const body = kind.parse(request.body)
    return request.tx(async (tx) => {
      const [made] = await tx<{ id: string }[]>`
        insert into concession (tenant_id, name, discount_type, value, is_active)
        values (app_current_tenant(), ${body.name}, ${body.type}, ${body.value}::numeric, ${body.offered})
        on conflict (tenant_id, name) do nothing returning id
      `
      if (!made) throw conflict(`There is already a concession called “${body.name}”.`)
      reply.code(201)
      return made
    })
  })

  /** How much it takes off is fixed once anyone has had it, this year or before. */
  app.put('/fees/concessions/:id', async (request) => {
    assertSchoolWide(request.require('fee.configure').scope)
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = kind.parse(request.body)
    return request.tx(async (tx) => {
      const [was] = await tx<{ given: boolean; same: boolean }[]>`
        select exists (select 1 from student_concession sc where sc.concession_id = c.id) as given,
               c.discount_type = ${body.type} and c.value = ${body.value}::numeric as same
          from concession c where c.id = ${id} for update
      `
      if (!was) throw notFound('No such concession.')
      if (was.given && !was.same) {
        throw conflict('Students already have this concession. Add a new one for the new amount, and stop offering this one.', 'concession_in_use')
      }
      const taken = await tx`select 1 from concession where name = ${body.name} and id <> ${id}`
      if (taken.length) throw conflict(`There is already a concession called “${body.name}”.`)
      await tx`
        update concession set name = ${body.name}, discount_type = ${body.type}, value = ${body.value}::numeric, is_active = ${body.offered}
         where id = ${id}
      `
      return { ok: true }
    })
  })

  /** Everyone with a concession this year, and what it has taken off their bills. */
  app.get('/fees/concessions/given', async (request) => {
    assertSchoolWide(request.require('fee.read').scope)
    return request.tx(async (tx) => ({
      data: await tx<Record<string, unknown>[]>`
        select st.id as "studentId", trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name,
               st.admission_no as "admissionNo", cl.name as "className", sec.name as "sectionName",
               (select coalesce(sum(i.concession_amount), 0)::numeric(12,2)::text from invoice i
                 where i.enrolment_id = e.id and i.status <> 'cancelled') as "takenOff",
               json_agg(json_build_object('name', c.name, 'type', c.discount_type, 'value', c.value::text,
                                          'feeName', fh.name, 'reason', sc.reason) order by fh.name nulls first) as concessions
          from student_concession sc
          join concession c on c.id = sc.concession_id
          join enrolment e on e.id = sc.enrolment_id and e.status = 'enrolled'
          join academic_session s on s.id = e.session_id and s.is_current
          join student st on st.id = e.student_id and st.deleted_at is null
          join section sec on sec.id = e.section_id
          join class_level cl on cl.id = sec.class_level_id
          left join fee_head fh on fh.id = sc.fee_head_id
         group by st.id, e.id, cl.id, sec.id
         order by cl.sort_order, sec.name, name
      `,
    }))
  })

  app.post('/fees/student/:studentId/concessions', async (request, reply) => {
    const principal = request.require('fee.concession')
    const { studentId } = studentParams.parse(request.params)
    const { preview } = previewing.parse(request.query)
    const body = z
      .object({
        concessionId: z.string().uuid(),
        /** Left out: every fee. */
        feeHeadId: z.string().uuid().optional(),
        // Asked for when it is given, not while looking at what it would do.
        reason: preview ? z.string().trim().max(300).default('') : z.string().trim().min(3).max(300),
      })
      .parse(request.body)

    const result = await saveOrPreview(request, preview, async (tx) => {
      await assertStudentInScope(tx, principal.scope, studentId)
      const enrolmentId = await thisYear(tx, studentId)

      const [offered] = await tx<{ name: string }[]>`select name from concession where id = ${body.concessionId} and is_active`
      if (!offered) throw badRequest('That concession is not offered any more.')
      if (body.feeHeadId) {
        const head = await tx`select 1 from fee_head where id = ${body.feeHeadId} and deleted_at is null`
        if (!head.length) throw badRequest('No such fee type.')
      }
      const [has] = await tx<{ name: string }[]>`
        select c.name from student_concession sc join concession c on c.id = sc.concession_id
         where sc.enrolment_id = ${enrolmentId} and sc.fee_head_id is not distinct from ${body.feeHeadId ?? null}::uuid
      `
      if (has) {
        throw conflict(`This student already has “${has.name}” on ${body.feeHeadId ? 'that fee' : 'all fees'}. Take it away first.`, 'has_concession')
      }

      const effect = await measured(tx, [enrolmentId], async () => {
        await tx`
          insert into student_concession (tenant_id, enrolment_id, concession_id, fee_head_id, reason, approved_by)
          values (app_current_tenant(), ${enrolmentId}, ${body.concessionId}, ${body.feeHeadId ?? null}, ${body.reason}, ${principal.user.userId})
        `
        await rebuildBills(tx, [enrolmentId])
      })
      return { ...effect, paidBills: await paidBills(tx, enrolmentId) }
    })
    reply.code(preview ? 200 : 201)
    return result
  })

  app.post('/fees/student/:studentId/concessions/:id/remove', async (request) => {
    const principal = request.require('fee.concession')
    const { studentId, id } = studentParams.extend({ id: z.string().uuid() }).parse(request.params)
    const { preview } = previewing.parse(request.query)
    return saveOrPreview(request, preview, async (tx) => {
      await assertStudentInScope(tx, principal.scope, studentId)
      const enrolmentId = await thisYear(tx, studentId)
      const effect = await measured(tx, [enrolmentId], async () => {
        const gone = await tx`delete from student_concession where id = ${id} and enrolment_id = ${enrolmentId} returning 1`
        if (!gone.length) throw notFound('This student does not have that concession.')
        await rebuildBills(tx, [enrolmentId])
      })
      return { ...effect, paidBills: await paidBills(tx, enrolmentId) }
    })
  })
}
