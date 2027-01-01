import type { FastifyInstance } from 'fastify'
import type { Fragment } from 'postgres'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { schoolDate, schoolToday } from '../../lib/school-day.js'
import { assertSectionInScope } from '../../rbac/scope.js'
import { alertUsers } from '../alerts/alerts.js'

/** The weekly timetable, and who covers when a teacher is on leave. */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30')
const idParam = z.object({ id: z.string().uuid() })

export type TimetableRow = {
  id: string
  weekday: number
  periodId: string
  periodName: string
  startTime: string
  endTime: string
  subjectId: string
  subjectName: string
  staffId: string | null
  staffName: string | null
}

const staffName = (tx: Tx) => tx`trim(st.first_name || ' ' || coalesce(st.last_name, ''))`

export async function timetableOf(tx: Tx, sectionId: string): Promise<TimetableRow[]> {
  return tx<TimetableRow[]>`
    select te.id, te.weekday, p.id as "periodId", p.name as "periodName",
           to_char(p.start_time, 'HH24:MI') as "startTime", to_char(p.end_time, 'HH24:MI') as "endTime",
           te.subject_id as "subjectId", sub.name as "subjectName",
           te.staff_id as "staffId", ${staffName(tx)} as "staffName"
      from timetable_entry te
      join period p on p.id = te.period_id
      join subject sub on sub.id = te.subject_id
      left join staff st on st.id = te.staff_id
     where te.section_id = ${sectionId}
     order by te.weekday, p.sort_order, p.start_time
  `
}

/**
 * Not at school that day: marked absent or on leave, or on approved leave.
 * Someone who came in after all is not away, whatever their leave says.
 */
const isAway = (tx: Tx, staffId: Fragment, date: string) => tx`(
  exists (select 1 from staff_attendance sa where sa.staff_id = ${staffId} and sa.date = ${date} and sa.status in ('absent', 'leave'))
  or (exists (select 1 from leave_request lr where lr.staff_id = ${staffId} and lr.status = 'approved'
                 and ${date}::date between lr.from_date and lr.to_date)
      and not exists (select 1 from staff_attendance sa where sa.staff_id = ${staffId} and sa.date = ${date} and sa.status in ('present', 'late'))))`

/** Their classes need nobody on these days any more. What has already happened stays. */
export async function dropCoverFor(tx: Tx, staffIds: string[], from: string, to: string) {
  if (!staffIds.length) return
  await tx`
    delete from substitution su using timetable_entry te
     where te.id = su.timetable_entry_id and te.staff_id in ${tx(staffIds)}
       and su.date between ${from}::date and ${to}::date and su.date >= ${schoolDate(tx)}
  `
}

/** Teaching staff with no class and no cover in that period, and not away that day. */
async function freeTeachers(tx: Tx, date: string, periodId: string) {
  return tx<{ id: string; name: string }[]>`
    select st.id, ${staffName(tx)} as name
      from staff st
     where st.deleted_at is null and st.status = 'active' and st.is_teaching
       and not exists (
         select 1 from timetable_entry te
           join academic_session s on s.id = te.session_id and s.is_current
          where te.staff_id = st.id and te.period_id = ${periodId} and te.weekday = extract(isodow from ${date}::date))
       and not exists (
         select 1 from substitution su join timetable_entry te on te.id = su.timetable_entry_id
          where su.staff_id = st.id and su.date = ${date} and te.period_id = ${periodId})
       and not ${isAway(tx, tx`st.id`, date)}
     order by st.first_name, st.last_name
  `
}

export type OpenCover = { date: string; periods: number; away: string }

/**
 * Days from today on with classes whose teacher is away and nobody to take
 * them yet. Today's periods drop off once they are over.
 */
export async function openCover(tx: Tx, only: { leaveId?: string; days?: number } = {}): Promise<OpenCover[]> {
  return tx<OpenCover[]>`
    select to_char(d.day, 'YYYY-MM-DD') as date, count(distinct te.id)::int as periods,
           string_agg(distinct ${staffName(tx)}, ', ') as away
      from tenant t
      join academic_session s on s.tenant_id = t.id and s.is_current
      cross join lateral (select (now() at time zone t.timezone)::date as today, (now() at time zone t.timezone)::time as clock) n
      cross join lateral (
        select lr.staff_id, g::date as day
          from leave_request lr
          cross join generate_series(greatest(lr.from_date, n.today, s.start_date)::timestamp,
                                     least(lr.to_date, s.end_date)::timestamp, interval '1 day') g
         where lr.status = 'approved' and lr.subject_type = 'staff'
           and ${only.leaveId ? tx`lr.id = ${only.leaveId}` : tx`true`}
           and not exists (select 1 from staff_attendance sa where sa.staff_id = lr.staff_id and sa.date = g::date and sa.status in ('present', 'late'))
        union
        select sa.staff_id, sa.date from staff_attendance sa
         where sa.date = n.today and sa.status in ('absent', 'leave') and ${only.leaveId ? tx`false` : tx`true`}) d
      join staff st on st.id = d.staff_id
      join timetable_entry te on te.session_id = s.id and te.staff_id = st.id and te.weekday = extract(isodow from d.day)
      join section sec on sec.id = te.section_id and sec.deleted_at is null
      join period p on p.id = te.period_id
     where t.id = app_current_tenant()
       and ${only.days !== undefined ? tx`d.day <= n.today + ${only.days}::int` : tx`true`}
       and (d.day > n.today or p.end_time > n.clock)
       and not exists (select 1 from substitution su where su.timetable_entry_id = te.id and su.date = d.day)
       and not exists (select 1 from holiday h where h.session_id = s.id and h.date = d.day and h.applies_to in ('all', 'students'))
     group by d.day order by d.day limit 14
  `
}

export async function timetableRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------ periods

  async function assertNoOverlap(tx: Tx, start: string, end: string, exceptId: string | null) {
    if (end <= start) throw badRequest('A period must end after it starts.')
    const [clash] = await tx<{ name: string }[]>`
      select name from period
       where start_time < ${end}::time and end_time > ${start}::time and id is distinct from ${exceptId}::uuid limit 1
    `
    if (clash) throw conflict(`Those times overlap “${clash.name}”.`)
  }

  app.post('/school/periods', async (request, reply) => {
    request.require('settings.manage')
    const body = z.object({ name: z.string().trim().min(1).max(40), startTime: time, endTime: time }).parse(request.body)
    return request.tx(async (tx) => {
      if ((await tx`select 1 from period where name = ${body.name}`).length) throw conflict(`There is already a period called “${body.name}”.`)
      await assertNoOverlap(tx, body.startTime, body.endTime, null)
      const [row] = await tx<{ id: string }[]>`
        insert into period (tenant_id, name, start_time, end_time)
        values (app_current_tenant(), ${body.name}, ${body.startTime}, ${body.endTime}) returning id
      `
      reply.code(201)
      return { id: row!.id }
    })
  })

  app.patch('/school/periods/:id', async (request) => {
    request.require('settings.manage')
    const { id } = idParam.parse(request.params)
    const body = z.object({ name: z.string().trim().min(1).max(40), startTime: time, endTime: time }).parse(request.body)
    return request.tx(async (tx) => {
      if ((await tx`select 1 from period where name = ${body.name} and id <> ${id}`).length) throw conflict(`There is already a period called “${body.name}”.`)
      await assertNoOverlap(tx, body.startTime, body.endTime, id)
      const rows = await tx`
        update period set name = ${body.name}, start_time = ${body.startTime}, end_time = ${body.endTime} where id = ${id} returning 1
      `
      if (!rows.length) throw notFound('No such period.')
      return { id }
    })
  })

  app.delete('/school/periods/:id', async (request) => {
    request.require('settings.manage')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const used = await tx`
        select 1 from timetable_entry where period_id = ${id}
        union all select 1 from attendance_record where period_id = ${id} limit 1
      `
      if (used.length) throw conflict('That period is used in a timetable. Clear it there first.', 'period_in_use')
      const rows = await tx`delete from period where id = ${id} returning 1`
      if (!rows.length) throw notFound('No such period.')
      return { id, removed: true }
    })
  })

  // ---------------------------------------------------------- timetable

  app.get('/timetable', async (request) => {
    const principal = request.requirePrincipal()
    const { sectionId } = z.object({ sectionId: z.string().uuid() }).parse(request.query)
    assertSectionInScope(principal.scope, sectionId)
    return request.tx(async (tx) => ({ data: await timetableOf(tx, sectionId) }))
  })

  /** A teacher's own week, plus cover from today on. */
  app.get('/timetable/mine', async (request) => {
    const { user } = request.requirePrincipal()
    return request.tx(async (tx) => {
      const [today, entries, covers] = await Promise.all([
        schoolToday(tx),
        tx<Record<string, unknown>[]>`
        select te.id, te.weekday, p.name as "periodName", to_char(p.start_time, 'HH24:MI') as "startTime",
               to_char(p.end_time, 'HH24:MI') as "endTime", sub.name as "subjectName",
               te.section_id as "sectionId", cl.name as "className", sec.name as "sectionName"
          from timetable_entry te
          join academic_session s on s.id = te.session_id and s.is_current
          join staff st on st.id = te.staff_id and st.user_id = ${user.userId}
          join period p on p.id = te.period_id
          join subject sub on sub.id = te.subject_id
          join section sec on sec.id = te.section_id and sec.deleted_at is null
          join class_level cl on cl.id = sec.class_level_id
         order by te.weekday, p.sort_order, p.start_time
      `,
        tx<Record<string, unknown>[]>`
        select su.id, to_char(su.date, 'YYYY-MM-DD') as date, p.name as "periodName",
               to_char(p.start_time, 'HH24:MI') as "startTime", to_char(p.end_time, 'HH24:MI') as "endTime",
               sub.name as "subjectName", te.section_id as "sectionId", cl.name as "className", sec.name as "sectionName",
               trim(away.first_name || ' ' || coalesce(away.last_name, '')) as "insteadOf"
          from substitution su
          join staff st on st.id = su.staff_id and st.user_id = ${user.userId}
          join timetable_entry te on te.id = su.timetable_entry_id
          join period p on p.id = te.period_id
          join subject sub on sub.id = te.subject_id
          join section sec on sec.id = te.section_id
          join class_level cl on cl.id = sec.class_level_id
          left join staff away on away.id = te.staff_id
         where su.date >= ${schoolDate(tx)}
         order by su.date, p.sort_order, p.start_time
      `,
      ])
      return { today, entries, covers }
    })
  })

  /** Sets one box of the timetable. */
  app.put('/timetable', async (request) => {
    request.require('settings.manage')
    const body = z
      .object({
        sectionId: z.string().uuid(),
        weekday: z.number().int().min(1).max(7),
        periodId: z.string().uuid(),
        subjectId: z.string().uuid(),
        staffId: z.string().uuid().nullable(),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const [section] = await tx<{ session_id: string }[]>`
        select sec.session_id from section sec join academic_session s on s.id = sec.session_id and s.is_current
         where sec.id = ${body.sectionId} and sec.deleted_at is null
      `
      if (!section) throw notFound('No such class this year.')
      if (!(await tx`select 1 from period where id = ${body.periodId}`).length) throw notFound('No such period.')
      if (!(await tx`select 1 from subject where id = ${body.subjectId} and deleted_at is null`).length) throw notFound('No such subject.')

      if (body.staffId) {
        const [teacher] = await tx<{ name: string }[]>`
          select ${staffName(tx)} as name from staff st where st.id = ${body.staffId} and st.deleted_at is null and st.status = 'active'
        `
        if (!teacher) throw notFound('No such teacher.')
        const [busy] = await tx<{ class: string }[]>`
          select cl.name || '-' || sec.name as class
            from timetable_entry te join section sec on sec.id = te.section_id join class_level cl on cl.id = sec.class_level_id
           where te.session_id = ${section.session_id} and te.staff_id = ${body.staffId}
             and te.weekday = ${body.weekday} and te.period_id = ${body.periodId} and te.section_id <> ${body.sectionId}
        `
        if (busy) throw conflict(`${teacher.name} already teaches ${busy.class} in that period.`, 'teacher_busy')
        // Teaching it is what opens the class to them: marks, homework, register.
        await tx`
          insert into teaching_assignment (tenant_id, session_id, staff_id, section_id, subject_id)
          values (app_current_tenant(), ${section.session_id}, ${body.staffId}, ${body.sectionId}, ${body.subjectId})
          on conflict do nothing
        `
      }
      const [before] = await tx<{ staff_id: string | null }[]>`
        select staff_id from timetable_entry
         where section_id = ${body.sectionId} and weekday = ${body.weekday} and period_id = ${body.periodId} for update
      `
      const [row] = await tx<{ id: string }[]>`
        insert into timetable_entry (tenant_id, session_id, section_id, weekday, period_id, subject_id, staff_id)
        values (app_current_tenant(), ${section.session_id}, ${body.sectionId}, ${body.weekday}, ${body.periodId}, ${body.subjectId}, ${body.staffId})
        on conflict (section_id, weekday, period_id) do update set subject_id = excluded.subject_id, staff_id = excluded.staff_id
        returning id
      `
      // Cover was arranged for the teacher who had it before.
      if (before && before.staff_id !== body.staffId) {
        await tx`delete from substitution where timetable_entry_id = ${row!.id} and date >= ${await schoolToday(tx)}::date`
      }
      return { id: row!.id }
    })
  })

  app.delete('/timetable/:id', async (request) => {
    request.require('settings.manage')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const rows = await tx`delete from timetable_entry where id = ${id} returning 1`
      if (!rows.length) throw notFound('No such entry.')
      return { id, removed: true }
    })
  })

  // -------------------------------------------------------------- cover

  /** Periods whose teacher is away that day, and who could take them. */
  app.get('/cover', async (request) => {
    request.require('settings.manage')
    const query = z.object({ date: z.string().date().optional() }).parse(request.query)
    return request.tx(async (tx) => {
      const date = query.date ?? (await schoolToday(tx))
      const [holiday] = await tx<{ name: string }[]>`
        select h.name from holiday h join academic_session s on s.id = h.session_id and s.is_current
         where h.date = ${date} and h.applies_to in ('all', 'students')
      `
      if (holiday) return { date, holiday: holiday.name, data: [] }
      const rows = await tx<(Record<string, unknown> & { periodId: string })[]>`
        select te.id as "entryId", p.id as "periodId", p.name as "periodName", to_char(p.start_time, 'HH24:MI') as "startTime",
               cl.name as "className", sec.name as "sectionName", sub.name as "subjectName",
               ${staffName(tx)} as "awayName",
               su.staff_id as "coverId", trim(c.first_name || ' ' || coalesce(c.last_name, '')) as "coverName"
          from timetable_entry te
          join academic_session s on s.id = te.session_id and s.is_current
          join staff st on st.id = te.staff_id
          join period p on p.id = te.period_id
          join section sec on sec.id = te.section_id and sec.deleted_at is null
          join class_level cl on cl.id = sec.class_level_id
          join subject sub on sub.id = te.subject_id
          left join substitution su on su.timetable_entry_id = te.id and su.date = ${date}
          left join staff c on c.id = su.staff_id
         where te.weekday = extract(isodow from ${date}::date)
           and ${isAway(tx, tx`te.staff_id`, date)}
         order by p.sort_order, p.start_time, cl.sort_order, sec.name
      `
      const free = new Map<string, { id: string; name: string }[]>()
      for (const periodId of new Set(rows.map((r) => r.periodId))) free.set(periodId, await freeTeachers(tx, date, periodId))
      return { date, holiday: null, data: rows.map((r) => ({ ...r, free: free.get(r.periodId)! })) }
    })
  })

  /** The days that still need someone, so the office need not look day by day. */
  app.get('/cover/open', async (request) => {
    request.require('settings.manage')
    return request.tx(async (tx) => ({ data: await openCover(tx) }))
  })

  app.put('/cover', async (request) => {
    const principal = request.require('settings.manage')
    const body = z
      .object({ entryId: z.string().uuid(), date: z.string().date(), staffId: z.string().uuid().nullable() })
      .parse(request.body)
    return request.tx(async (tx) => {
      if (body.date < (await schoolToday(tx))) throw badRequest('That day has passed.')
      const [entry] = await tx<{ period_id: string; period: string; class: string; subject: string; on_day: boolean }[]>`
        select te.period_id, p.name as period, cl.name || '-' || sec.name as class, sub.name as subject,
               te.weekday = extract(isodow from ${body.date}::date) as on_day
          from timetable_entry te
          join academic_session s on s.id = te.session_id and s.is_current
          join period p on p.id = te.period_id join section sec on sec.id = te.section_id
          join class_level cl on cl.id = sec.class_level_id join subject sub on sub.id = te.subject_id
         where te.id = ${body.entryId} for update of te
      `
      if (!entry) throw notFound('No such entry.')
      if (!entry.on_day) throw badRequest('That class does not meet on that day.')
      const [current] = await tx<{ staff_id: string }[]>`
        select staff_id from substitution where timetable_entry_id = ${body.entryId} and date = ${body.date}
      `
      if (current?.staff_id === body.staffId) return { ok: true }
      await tx`delete from substitution where timetable_entry_id = ${body.entryId} and date = ${body.date}`
      if (!body.staffId) return { ok: true }

      // Two classes given to one teacher at the same moment wait here.
      await tx`select 1 from staff where id = ${body.staffId} for update`
      if (!(await freeTeachers(tx, body.date, entry.period_id)).some((t) => t.id === body.staffId)) {
        throw conflict('That teacher is not free in that period.', 'teacher_busy')
      }
      const [row] = await tx<{ id: string; user_id: string | null }[]>`
        insert into substitution (tenant_id, timetable_entry_id, date, staff_id, created_by)
        values (app_current_tenant(), ${body.entryId}, ${body.date}, ${body.staffId}, ${principal.user.userId})
        returning id, (select user_id from staff where id = ${body.staffId}) as user_id
      `
      if (row!.user_id) {
        const date = body.date.split('-').reverse().join('/')
        await alertUsers(tx, [row!.user_id], 'cover', { class: entry.class, date, period: entry.period, subject: entry.subject }, `cover:${row!.id}`)
      }
      return { ok: true }
    })
  })
}
