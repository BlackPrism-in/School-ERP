import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import type { Principal } from '../../plugins/context.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { teachesSubject } from '../../rbac/scope.js'
import { alertFamilies } from '../alerts/alerts.js'
import { attachments } from '../files/routes.js'
import { schoolToday } from '../../lib/school-day.js'

/**
 * Homework: set by the teacher of that subject in that class, read by the
 * families of that class (see parent/routes.ts). The rule is the same as for
 * marks. A class teacher can read everything set for their class.
 */

const title = z.string().trim().min(1).max(200)
const body = z.string().trim().max(5000)

/** Loads homework this person may change: whoever teaches that subject there now, or the office. */
export async function loadEditable(tx: Tx, principal: Principal, id: string) {
  const [row] = await tx<{ section_id: string; subject_id: string; due_date: string }[]>`
    select section_id, subject_id, to_char(due_date, 'YYYY-MM-DD') as due_date
      from homework where id = ${id} and deleted_at is null
  `
  if (!row) throw notFound('No such homework.')
  if (!(await teachesSubject(tx, principal, row.section_id, row.subject_id))) {
    throw forbidden('You can only change homework for the subjects you teach.')
  }
  return row
}

export async function homeworkRoutes(app: FastifyInstance) {
  /** GET /homework/options — the class and subject pairs this person may set homework for. */
  app.get('/homework/options', async (request) => {
    const principal = request.require('homework.write')
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select sec.id as "sectionId", cl.name as "className", sec.name as "sectionName",
               sub.id as "subjectId", sub.name as "subjectName"
          from teaching_assignment ta
          join academic_session s on s.id = ta.session_id and s.is_current
          join staff st on st.id = ta.staff_id
          join section sec on sec.id = ta.section_id and sec.deleted_at is null
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = ta.subject_id
         where ${principal.scope.kind === 'all' ? tx`true` : tx`st.user_id = ${principal.user.userId}`}
         group by sec.id, cl.id, sub.id
         order by cl.sort_order, cl.name, sec.name, sub.name
      `
      return { data: rows }
    })
  })

  app.get('/homework', async (request) => {
    const principal = request.require('homework.write')
    const query = z.object({ sectionId: z.string().uuid().optional() }).parse(request.query)
    const all = principal.scope.kind === 'all'

    return request.tx(async (tx) => {
      // Mine to change; the class teacher additionally reads the whole class.
      const teaches = tx`exists (
        select 1 from teaching_assignment ta join staff st on st.id = ta.staff_id
         where st.user_id = ${principal.user.userId}
           and ta.section_id = h.section_id and ta.subject_id = h.subject_id
      )`
      const rows = await tx<(Record<string, unknown> & { seenCount: string; studentCount: string })[]>`
        select h.id, h.title, h.body, to_char(h.due_date, 'YYYY-MM-DD') as "dueDate",
               h.created_at as "createdAt", u.display_name as "createdBy",
               h.section_id as "sectionId", cl.name as "className", sec.name as "sectionName",
               h.subject_id as "subjectId", sub.name as "subjectName",
               (${all} or ${teaches}) as "canEdit",
               ${attachments(tx, 'homework', tx`h.id`)} as files,
               (select count(*) from enrolment e
                 where e.section_id = h.section_id and e.status = 'enrolled') as "studentCount",
               (select count(*) from homework_seen hs
                  join enrolment e on e.id = hs.enrolment_id
                                  and e.section_id = h.section_id and e.status = 'enrolled'
                 where hs.homework_id = h.id) as "seenCount"
          from homework h
          join academic_session s on s.id = h.session_id and s.is_current
          join section sec on sec.id = h.section_id
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = h.subject_id
          left join app_user u on u.id = h.created_by
         where h.deleted_at is null
           and ${query.sectionId ? tx`h.section_id = ${query.sectionId}` : tx`true`}
           and ${all ? tx`true` : tx`(${teaches} or exists (
                 select 1 from staff st
                  where st.id = sec.class_teacher_id and st.user_id = ${principal.user.userId}
               ))`}
         order by h.due_date desc, h.created_at desc
         limit 100
      `
      return {
        today: await schoolToday(tx),
        data: rows.map((r) => ({ ...r, seenCount: Number(r.seenCount), studentCount: Number(r.studentCount) })),
      }
    })
  })

  app.post('/homework', async (request, reply) => {
    const principal = request.require('homework.write')
    const input = z
      .object({
        sectionId: z.string().uuid(),
        subjectId: z.string().uuid(),
        title,
        body: body.default(''),
        dueDate: z.string().date(),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const [section] = await tx<{ session_id: string }[]>`
        select sec.session_id from section sec
          join academic_session s on s.id = sec.session_id and s.is_current
         where sec.id = ${input.sectionId} and sec.deleted_at is null
      `
      if (!section) throw notFound('No such class this year.')
      const [subject] = await tx`select 1 from subject where id = ${input.subjectId} and deleted_at is null`
      if (!subject) throw notFound('No such subject.')
      if (!(await teachesSubject(tx, principal, input.sectionId, input.subjectId))) {
        throw forbidden('You can only set homework for the subjects you teach in that class.')
      }
      if (input.dueDate < (await schoolToday(tx))) throw badRequest('Choose a due date that has not passed.')

      const [row] = await tx<{ id: string }[]>`
        insert into homework (tenant_id, session_id, section_id, subject_id, title, body, due_date, created_by)
        values (app_current_tenant(), ${section.session_id}, ${input.sectionId}, ${input.subjectId},
                ${input.title}, ${input.body}, ${input.dueDate}, ${principal.user.userId})
        returning id
      `
      const [subjectRow] = await tx<{ name: string }[]>`select name from subject where id = ${input.subjectId}`
      const families = await tx<{ id: string }[]>`select id from enrolment where section_id = ${input.sectionId} and status = 'enrolled'`
      await alertFamilies(tx, families.map((f) => f.id), 'homework', { subject: subjectRow!.name, title: input.title }, `homework:${row!.id}`)
      reply.code(201)
      return { id: row!.id }
    })
  })

  app.patch('/homework/:id', async (request) => {
    const principal = request.require('homework.write')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const input = z
      .object({ title: title.optional(), body: body.optional(), dueDate: z.string().date().optional() })
      .parse(request.body)

    return request.tx(async (tx) => {
      const current = await loadEditable(tx, principal, id)
      // Old homework can still be reworded; only a new date has to lie ahead.
      if (input.dueDate && input.dueDate !== current.due_date && input.dueDate < (await schoolToday(tx))) {
        throw badRequest('Choose a due date that has not passed.')
      }
      const patch: Record<string, unknown> = {}
      if (input.title !== undefined) patch.title = input.title
      if (input.body !== undefined) patch.body = input.body
      if (input.dueDate !== undefined) patch.due_date = input.dueDate
      if (Object.keys(patch).length) await tx`update homework set ${tx(patch)} where id = ${id}`
      return { id }
    })
  })

  app.delete('/homework/:id', async (request) => {
    const principal = request.require('homework.write')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    return request.tx(async (tx) => {
      await loadEditable(tx, principal, id)
      await tx`update homework set deleted_at = now() where id = ${id}`
      return { id, removed: true }
    })
  })
}
