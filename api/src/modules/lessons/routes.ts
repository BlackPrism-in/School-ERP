import type { FastifyInstance } from 'fastify'
import type { Fragment } from 'postgres'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import type { Principal } from '../../plugins/context.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { alertUsers } from '../alerts/alerts.js'

/**
 * Lesson plans: one for each subject in each class, week by week. Only whoever
 * teaches it writes it, the office included. Whoever manages the staff reviews.
 */

const DAY = 86_400_000
/** How far ahead a plan can be written. */
const WEEKS_AHEAD = 8

const idParam = z.object({ id: z.string().uuid() })
const weekQuery = z.object({ week: z.string().date().optional() })
const text = { topic: z.string().trim().min(1).max(200), how: z.string().trim().max(3000).default(''), send: z.boolean().default(false) }

const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10)
const mondayOf = (date: string) => plusDays(date, -((new Date(date).getUTCDay() + 6) % 7))
const shown = (date: string) => date.split('-').reverse().join('/')

const reviews = (principal: Principal) => principal.permissions.has('staff.write')

/** The week asked for. On a Sunday the one that matters is the next. */
async function weeks(tx: Tx, asked?: string) {
  const today = await schoolToday(tx)
  const thisWeek = mondayOf(plusDays(today, new Date(today).getUTCDay() === 0 ? 1 : 0))
  return { today, thisWeek, lastWeek: plusDays(thisWeek, WEEKS_AHEAD * 7), week: asked ? mondayOf(asked) : thisWeek }
}

const teaches = (tx: Tx, userId: string, section: Fragment, subject: Fragment) => tx`exists (
  select 1 from teaching_assignment ta
    join staff st on st.id = ta.staff_id and st.deleted_at is null
    join academic_session s on s.id = ta.session_id and s.is_current
   where st.user_id = ${userId} and ta.section_id = ${section} and ta.subject_id = ${subject}
)`

const columns = (tx: Tx) => tx`
  p.id, p.topic, p.how, p.status, p.version, p.review_note as note, p.sent_at as "sentAt",
  to_char(p.week_start, 'YYYY-MM-DD') as "weekStart", w.display_name as "writtenBy", r.display_name as "reviewedBy"
`
const people = (tx: Tx) => tx`join app_user w on w.id = p.written_by left join app_user r on r.id = p.reviewed_by`

/** Loads a plan this person teaches and locks it, so two taps cannot cross. */
async function mine(tx: Tx, principal: Principal, id: string) {
  const [row] = await tx<{ status: string; week: string; teaches: boolean }[]>`
    select p.status, to_char(p.week_start, 'YYYY-MM-DD') as week,
           ${teaches(tx, principal.user.userId, tx`p.section_id`, tx`p.subject_id`)} as teaches
      from lesson_plan p where p.id = ${id} for update
  `
  if (!row) throw notFound('No such lesson plan.')
  if (!row.teaches) throw forbidden('You can only change plans for the subjects you teach.')
  return row
}

const assertOpen = (status: string) => {
  if (status === 'sent') throw conflict('This plan has been sent. Take it back to change it.', 'plan_sent')
  if (status === 'approved') throw conflict('This plan is approved. Ask the principal to send it back if it has to change.', 'plan_approved')
}

/** Sending means asking for a review. A principal who teaches needs nobody's. */
function sending(tx: Tx, principal: Principal) {
  return reviews(principal)
    ? tx`status = 'approved', version = version + 1, sent_at = now(), review_note = null, reviewed_by = ${principal.user.userId}, reviewed_at = now()`
    : tx`status = 'sent', version = version + 1, sent_at = now()`
}

/** One alert a day for each teacher's week, however many classes they have. */
async function tellOffice(tx: Tx, principal: Principal, week: string) {
  if (reviews(principal)) return
  const office = await tx<{ id: string }[]>`
    select distinct ur.user_id as id from user_role ur join role r on r.id = ur.role_id where r.key = 'admin'
  `
  await alertUsers(tx, office.map((o) => o.id), 'plans_sent', { name: principal.user.displayName, week: shown(week) },
    `plans:${week}:${principal.user.userId}:${await schoolToday(tx)}`)
}

export async function lessonRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------- teacher

  /** Everything this person teaches, each with its plan for the week or none. */
  app.get('/lesson-plans/mine', async (request) => {
    const principal = request.require('homework.write')
    const query = weekQuery.parse(request.query)
    return request.tx(async (tx) => {
      const { today, thisWeek, lastWeek, week } = await weeks(tx, query.week)
      const rows = await tx<Record<string, unknown>[]>`
        select sec.id as "sectionId", cl.name as "className", sec.name as "sectionName",
               sub.id as "subjectId", sub.name as "subjectName",
               (select count(*)::int from timetable_entry te
                 where te.section_id = sec.id and te.subject_id = sub.id) as periods,
               (select jsonb_build_object('weekStart', b.week_start, 'topic', b.topic) from lesson_plan b
                 where b.section_id = sec.id and b.subject_id = sub.id and b.week_start < ${week}
                 order by b.week_start desc limit 1) as before,
               (select to_jsonb(x) from (
                  select ${columns(tx)} from lesson_plan p ${people(tx)}
                   where p.section_id = sec.id and p.subject_id = sub.id and p.week_start = ${week}) x) as plan
          from section sec
          join academic_session s on s.id = sec.session_id and s.is_current
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on ${teaches(tx, principal.user.userId, tx`sec.id`, tx`sub.id`)}
         where sec.deleted_at is null
         order by cl.sort_order, cl.name, sec.name, sub.name
      `
      const [session] = await tx<{ inside: boolean }[]>`
        select (start_date <= ${week}::date + 6 and end_date >= ${week}::date) as inside from academic_session where is_current
      `
      return { today, week, thisWeek, canWrite: !!session?.inside && week >= thisWeek && week <= lastWeek, data: rows }
    })
  })

  /** The same plan for one class or several, such as 5 A and 5 B. */
  app.post('/lesson-plans', async (request, reply) => {
    const principal = request.require('homework.write')
    const body = z
      .object({ week: z.string().date(), subjectId: z.string().uuid(), sectionIds: z.array(z.string().uuid()).min(1).max(20), ...text })
      .parse(request.body)
    const sectionIds = [...new Set(body.sectionIds)]
    return request.tx(async (tx) => {
      const { thisWeek, lastWeek, week } = await weeks(tx, body.week)
      if (week < thisWeek) throw badRequest('That week has passed.')
      if (week > lastWeek) throw badRequest(`Plans can be written up to ${WEEKS_AHEAD} weeks ahead.`)

      const sections = await tx<{ id: string; name: string; session_id: string; inside: boolean; taken: boolean }[]>`
        select sec.id, cl.name || ' ' || sec.name as name, sec.session_id,
               (s.start_date <= ${week}::date + 6 and s.end_date >= ${week}::date) as inside,
               exists (select 1 from lesson_plan p
                        where p.section_id = sec.id and p.subject_id = ${body.subjectId} and p.week_start = ${week}) as taken
          from section sec
          join academic_session s on s.id = sec.session_id and s.is_current
          join class_level cl on cl.id = sec.class_level_id
         where sec.id in ${tx(sectionIds)} and sec.deleted_at is null
           and ${teaches(tx, principal.user.userId, tx`sec.id`, tx`${body.subjectId}::uuid`)}
      `
      if (sections.length < sectionIds.length) throw forbidden('You can only plan the subjects you teach in that class.')
      if (!sections[0]!.inside) throw badRequest('That week is outside this school year.')
      const taken = sections.filter((s) => s.taken).map((s) => s.name)
      if (taken.length) throw conflict(`There is already a plan for ${taken.join(', ')} that week. Open that one.`, 'plan_exists')

      const made = await tx<{ id: string }[]>`
        insert into lesson_plan (tenant_id, session_id, section_id, subject_id, week_start, topic, how, written_by)
        select app_current_tenant(), sec.session_id, sec.id, ${body.subjectId}, ${week}, ${body.topic}, ${body.how}, ${principal.user.userId}
          from section sec where sec.id in ${tx(sectionIds)}
        on conflict (section_id, subject_id, week_start) do nothing
        returning id
      `
      // Someone who shares the subject wrote one in the same moment.
      if (made.length < sectionIds.length) throw conflict('Someone has just written a plan for that week. Open that one.', 'plan_exists')
      if (body.send) {
        await tx`update lesson_plan set ${sending(tx, principal)} where id in ${tx(made.map((m) => m.id))}`
        await tellOffice(tx, principal, week)
      }
      reply.code(201)
      return { ids: made.map((m) => m.id) }
    })
  })

  app.patch('/lesson-plans/:id', async (request) => {
    const principal = request.require('homework.write')
    const { id } = idParam.parse(request.params)
    const body = z.object(text).parse(request.body)
    return request.tx(async (tx) => {
      const plan = await mine(tx, principal, id)
      assertOpen(plan.status)
      await tx`
        update lesson_plan set topic = ${body.topic}, how = ${body.how}, written_by = ${principal.user.userId}
          ${body.send ? tx`, ${sending(tx, principal)}` : tx``}
         where id = ${id}
      `
      if (body.send) await tellOffice(tx, principal, plan.week)
      return { id }
    })
  })

  /** Until it has been read, a sent plan can be changed. */
  app.post('/lesson-plans/:id/take-back', async (request) => {
    const principal = request.require('homework.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const plan = await mine(tx, principal, id)
      if (plan.status !== 'sent') throw conflict('The principal has already answered this plan.', 'plan_answered')
      await tx`update lesson_plan set status = 'draft' where id = ${id}`
      return { id }
    })
  })

  app.delete('/lesson-plans/:id', async (request) => {
    const principal = request.require('homework.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      assertOpen((await mine(tx, principal, id)).status)
      await tx`delete from lesson_plan where id = ${id}`
      return { id, removed: true }
    })
  })

  // -------------------------------------------------------------- office

  /** What waits for an answer, whichever week it is for, and who has sent a plan for this one. */
  app.get('/lesson-plans', async (request) => {
    request.require('staff.write')
    const query = weekQuery.parse(request.query)
    return request.tx(async (tx) => {
      const { today, thisWeek, week } = await weeks(tx, query.week)
      const named = tx`cl.name as "className", sec.name as "sectionName", sub.name as "subjectName"`
      const waiting = await tx<Record<string, unknown>[]>`
        select ${columns(tx)}, ${named}
          from lesson_plan p ${people(tx)}
          join academic_session s on s.id = p.session_id and s.is_current
          join section sec on sec.id = p.section_id
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = p.subject_id
         where p.status = 'sent'
         order by p.week_start, p.sent_at
         limit 200
      `
      // A draft is the teacher's own business, so it counts as not sent.
      const rows = await tx<Record<string, unknown>[]>`
        select sec.id as "sectionId", sub.id as "subjectId", ${named}, t.teachers,
               (select to_jsonb(x) from (
                  select ${columns(tx)} from lesson_plan p ${people(tx)}
                   where p.section_id = sec.id and p.subject_id = sub.id and p.week_start = ${week} and p.status <> 'draft') x) as plan
          from (
            select ta.section_id, ta.subject_id,
                   string_agg(distinct trim(st.first_name || ' ' || coalesce(st.last_name, '')), ', ') as teachers
              from teaching_assignment ta
              join academic_session s on s.id = ta.session_id and s.is_current
              join staff st on st.id = ta.staff_id and st.deleted_at is null
             group by ta.section_id, ta.subject_id
          ) t
          join section sec on sec.id = t.section_id and sec.deleted_at is null
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = t.subject_id
         order by cl.sort_order, cl.name, sec.name, sub.name
      `
      return { today, week, thisWeek, waiting, data: rows }
    })
  })

  app.post('/lesson-plans/:id/review', async (request) => {
    const principal = request.require('staff.write')
    const { id } = idParam.parse(request.params)
    const body = z.object({ approve: z.boolean(), version: z.number().int(), note: z.string().trim().max(500).default('') }).parse(request.body)
    if (!body.approve && body.note.length < 3) throw badRequest('Say what to change, so they know what to do next.', 'reason_required')
    return request.tx(async (tx) => {
      const [plan] = await tx<{ status: string; version: number; written_by: string; class: string; subject: string }[]>`
        select p.status, p.version, p.written_by, cl.name || ' ' || sec.name as class, sub.name as subject
          from lesson_plan p
          join section sec on sec.id = p.section_id
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = p.subject_id
         where p.id = ${id} for update of p
      `
      if (!plan || plan.status === 'draft') throw notFound('The teacher has taken this plan back.')
      if (plan.version !== body.version) throw conflict('The teacher has changed this plan since you opened it. Read it again.', 'plan_changed')
      // An approved plan can still be sent back; anything else is settled.
      if (plan.status !== 'sent' && (body.approve || plan.status !== 'approved')) throw conflict('This plan has already been answered.', 'plan_answered')
      await tx`
        update lesson_plan set status = ${body.approve ? 'approved' : 'returned'}, review_note = ${body.note || null},
               reviewed_by = ${principal.user.userId}, reviewed_at = now()
         where id = ${id}
      `
      if (!body.approve && plan.written_by !== principal.user.userId) {
        await alertUsers(tx, [plan.written_by], 'plan_returned', { class: plan.class, subject: plan.subject }, `plan-returned:${id}:${plan.version}`)
      }
      return { id, status: body.approve ? 'approved' : 'returned' }
    })
  })
}
