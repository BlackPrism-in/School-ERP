import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { env } from '../../env.js'
import { badRequest, conflict } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { dropCoverFor, openCover } from '../timetable/routes.js'

/**
 * Who on the staff came to work. The office marks the day; everyone can see
 * their own. The month sheet is what salaries will later be worked out from,
 * so an old entry changes only with a written reason.
 */

const STATUSES = ['present', 'late', 'half_day', 'absent', 'leave'] as const
type Status = (typeof STATUSES)[number]
const CAME = new Set<Status>(['present', 'late', 'half_day'])

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30')
const monthQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2027-01').optional() })
const saveBody = z.object({
  date: z.string().date(),
  entries: z
    .array(
      z.object({
        staffId: z.string().uuid(),
        /** Null takes a mark back, for a day marked by mistake. */
        status: z.enum(STATUSES).nullable(),
        checkIn: time.nullish(),
        checkOut: time.nullish(),
        note: z.string().trim().max(300).nullish(),
      }),
    )
    .min(1)
    .max(500),
})

const fullName = (tx: Tx) => tx`trim(st.first_name || ' ' || coalesce(st.last_name, ''))`
/** On the staff that day: joined by then, and not left yet. */
const employedOn = (tx: Tx, date: string) =>
  tx`st.deleted_at is null and st.status in ('active', 'on_leave')
     and (st.join_date is null or st.join_date <= ${date}::date) and (st.exit_date is null or st.exit_date >= ${date}::date)`

/** The school year a day falls in this year, and why it cannot be marked, if it cannot. */
async function loadDay(tx: Tx, date: string) {
  const [session] = await tx<{ id: string; name: string; inside: boolean; holiday: string | null }[]>`
    select s.id, s.name, ${date}::date between s.start_date and s.end_date as inside,
           (select h.name from holiday h where h.session_id = s.id and h.date = ${date} and h.applies_to in ('all', 'staff') limit 1) as holiday
      from academic_session s where s.is_current
  `
  if (!session) throw badRequest('No current academic session.')
  if (!session.inside) throw badRequest(`That day is outside the ${session.name} school year.`, 'date_outside_session')
  return session
}

const settled = (markedAt: Date | null) => !!markedAt && Date.now() - markedAt.getTime() > env().ATTENDANCE_EDIT_WINDOW_HOURS * 3_600_000

type Count = { present: number; late: number; halfDay: number; absent: number; leave: number; worked: number }
function count(statuses: Status[]): Count {
  const n = (s: Status) => statuses.filter((x) => x === s).length
  const c = { present: n('present'), late: n('late'), halfDay: n('half_day'), absent: n('absent'), leave: n('leave') }
  return { ...c, worked: c.present + c.late + c.halfDay / 2 }
}

/** The days of a month, as the school's calendar has them. */
async function loadMonth(tx: Tx, asked: string | undefined) {
  const today = await schoolToday(tx)
  const month = asked ?? today.slice(0, 7)
  const from = `${month}-01`
  const holidays = await tx<{ date: string; name: string }[]>`
    select distinct on (h.date) to_char(h.date, 'YYYY-MM-DD') as date, h.name from holiday h
     where h.date >= ${from}::date and h.date < ${from}::date + interval '1 month' and h.applies_to in ('all', 'staff')
     order by h.date
  `
  return { today, month, from, holidays }
}

export async function staffAttendanceRoutes(app: FastifyInstance) {
  app.get('/staff-attendance', async (request) => {
    request.require('staff.write')
    const query = z.object({ date: z.string().date().optional() }).parse(request.query)
    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      const date = query.date ?? today
      if (date > today) throw badRequest('That day has not come yet.', 'future_date')
      const { holiday } = await loadDay(tx, date)
      const rows = await tx<
        {
          staffId: string; name: string; employeeNo: string; designation: string | null; status: Status | null
          checkIn: string | null; checkOut: string | null; note: string | null; markedAt: Date | null; markedBy: string | null; onLeave: boolean
        }[]
      >`
        select st.id as "staffId", ${fullName(tx)} as name, st.employee_no as "employeeNo", st.designation,
               sa.status, to_char(sa.check_in, 'HH24:MI') as "checkIn", to_char(sa.check_out, 'HH24:MI') as "checkOut",
               sa.remarks as note, sa.marked_at as "markedAt", u.display_name as "markedBy",
               (st.status = 'on_leave' or exists (
                  select 1 from leave_request lr where lr.staff_id = st.id and lr.status = 'approved'
                     and ${date}::date between lr.from_date and lr.to_date)) as "onLeave"
          from staff st
          left join staff_attendance sa on sa.staff_id = st.id and sa.date = ${date}
          left join app_user u on u.id = sa.marked_by
         where sa.id is not null or (${employedOn(tx, date)})
         order by st.first_name, st.last_name, st.employee_no
      `
      return {
        date,
        today,
        holiday,
        editWindowHours: env().ATTENDANCE_EDIT_WINDOW_HOURS,
        data: rows.map((r) => ({ ...r, needsReason: settled(r.markedAt) })),
      }
    })
  })

  app.put('/staff-attendance', async (request) => {
    const principal = request.require('staff.write')
    const { date, entries } = saveBody.parse(request.body)
    const ids = entries.map((e) => e.staffId)
    if (new Set(ids).size !== ids.length) throw badRequest('Someone is on that list twice.')

    return request.tx(async (tx) => {
      const today = await schoolToday(tx)
      if (date > today) throw badRequest('That day has not come yet.', 'future_date')
      const session = await loadDay(tx, date)
      if (session.holiday) throw conflict(`That day is a holiday (${session.holiday}).`, 'is_holiday')

      // One at a time per person, so two people saving are compared with each other.
      const before = await tx<{ id: string; name: string; employed: boolean; status: Status | null; markedAt: Date | null; wasAway: boolean }[]>`
        select st.id, ${fullName(tx)} as name, (${employedOn(tx, date)}) as employed, sa.status, sa.marked_at as "markedAt",
               (coalesce(sa.status in ('absent', 'leave'), false) or (coalesce(sa.status not in ('present', 'late'), true) and exists (
                  select 1 from leave_request lr where lr.staff_id = st.id and lr.status = 'approved'
                     and ${date}::date between lr.from_date and lr.to_date))) as "wasAway"
          from staff st left join staff_attendance sa on sa.staff_id = st.id and sa.date = ${date}
         where st.id in ${tx(ids)} order by st.id for update of st
      `
      const byId = new Map(before.map((b) => [b.id, b]))

      for (const e of entries) {
        const was = byId.get(e.staffId)
        if (!was || (!was.employed && !was.status)) throw badRequest('Someone on that list does not work here on that day.', 'not_on_staff')
        if (e.status && !CAME.has(e.status) && (e.checkIn || e.checkOut)) throw badRequest(`${was.name} was away, so there is no time to note.`)
        if (e.checkIn && e.checkOut && e.checkOut < e.checkIn) throw badRequest(`${was.name} cannot leave before arriving.`)
        if (was.status && was.status !== e.status && settled(was.markedAt)) {
          const hours = env().ATTENDANCE_EDIT_WINDOW_HOURS
          if (!e.status) throw badRequest(`${was.name} was marked more than ${hours} hours ago. Change the mark and say why instead of removing it.`, 'reason_required')
          if ((e.note ?? '').length < 3) throw badRequest(`${was.name} was marked more than ${hours} hours ago. Say why it changes.`, 'reason_required')
        }
      }

      const cleared = entries.filter((e) => !e.status).map((e) => e.staffId)
      if (cleared.length) await tx`delete from staff_attendance where date = ${date} and staff_id in ${tx(cleared)}`
      const marks = entries
        .filter((e) => e.status)
        .map((e) => ({ staff_id: e.staffId, status: e.status, check_in: e.checkIn ?? null, check_out: e.checkOut ?? null, remarks: e.note || null }))
      if (marks.length) {
        await tx`
          insert into staff_attendance as sa (tenant_id, session_id, staff_id, date, status, check_in, check_out, remarks, marked_by, marked_at)
          select app_current_tenant(), ${session.id}, m.staff_id, ${date}, m.status, m.check_in, m.check_out, m.remarks, ${principal.user.userId}, clock_timestamp()
            from jsonb_to_recordset(${tx.json(marks)}::jsonb) as m(staff_id uuid, status text, check_in time, check_out time, remarks text)
          on conflict (staff_id, date) do update
             set status = excluded.status, check_in = excluded.check_in, check_out = excluded.check_out, remarks = excluded.remarks,
                 marked_by = excluded.marked_by, marked_at = excluded.marked_at
           where (sa.status, sa.check_in, sa.check_out, sa.remarks) is distinct from (excluded.status, excluded.check_in, excluded.check_out, excluded.remarks)
        `
      }

      if (date < today) return { saved: entries.length, coverPeriods: 0 }
      // Someone who is in takes their own classes again; someone who is away
      // cannot stand in for anybody else.
      const back = entries.filter((e) => (e.status === 'present' || e.status === 'late') && byId.get(e.staffId)!.wasAway).map((e) => e.staffId)
      await dropCoverFor(tx, back, date, date)
      const away = entries.filter((e) => e.status === 'absent' || e.status === 'leave').map((e) => e.staffId)
      if (away.length) await tx`delete from substitution where date = ${date} and staff_id in ${tx(away)}`
      const open = (await openCover(tx, { days: 0 })).find((d) => d.date === date)
      return { saved: entries.length, coverPeriods: open?.periods ?? 0 }
    })
  })

  /** Everyone's month on one sheet. */
  app.get('/staff-attendance/month', async (request) => {
    request.require('staff.write')
    const query = monthQuery.parse(request.query)
    return request.tx(async (tx) => {
      const { today, month, from, holidays } = await loadMonth(tx, query.month)
      const rows = await tx<
        { staffId: string; name: string; employeeNo: string; designation: string | null; joined: string | null; left: string | null; days: Record<string, Status> }[]
      >`
        select st.id as "staffId", ${fullName(tx)} as name, st.employee_no as "employeeNo", st.designation,
               to_char(st.join_date, 'YYYY-MM-DD') as joined, to_char(st.exit_date, 'YYYY-MM-DD') as left,
               coalesce(m.days, '{}'::jsonb) as days
          from staff st
          left join (
            select staff_id, jsonb_object_agg(to_char(date, 'YYYY-MM-DD'), status) as days from staff_attendance
             where date >= ${from}::date and date < ${from}::date + interval '1 month' group by staff_id) m on m.staff_id = st.id
         where m.staff_id is not null
            or (st.deleted_at is null and st.status in ('active', 'on_leave')
                and (st.join_date is null or st.join_date < ${from}::date + interval '1 month') and (st.exit_date is null or st.exit_date >= ${from}::date))
         order by st.first_name, st.last_name, st.employee_no
      `
      const marked = [...new Set(rows.flatMap((r) => Object.keys(r.days)))].sort()
      return {
        month,
        today,
        holidays,
        daysMarked: marked.length,
        data: rows.map(({ joined, left, ...r }) => ({
          ...r,
          ...count(Object.values(r.days)),
          // Days the register was taken but this person was missed out.
          missed: marked.filter((d) => !r.days[d] && (!joined || joined <= d) && (!left || left >= d)).length,
        })),
      }
    })
  })

  /** A person's own month. */
  app.get('/staff-attendance/mine', async (request) => {
    const { user } = request.requirePrincipal()
    const query = monthQuery.parse(request.query)
    return request.tx(async (tx) => {
      const [me] = await tx<{ id: string }[]>`select id from staff where user_id = ${user.userId} and deleted_at is null`
      const { today, month, from, holidays } = await loadMonth(tx, query.month)
      const data = me
        ? await tx<{ date: string; status: Status; checkIn: string | null; checkOut: string | null; note: string | null }[]>`
            select to_char(date, 'YYYY-MM-DD') as date, status, to_char(check_in, 'HH24:MI') as "checkIn",
                   to_char(check_out, 'HH24:MI') as "checkOut", remarks as note
              from staff_attendance
             where staff_id = ${me.id} and date >= ${from}::date and date < ${from}::date + interval '1 month' order by date desc`
        : []
      return { onStaff: !!me, month, today, holidays, ...count(data.map((d) => d.status)), data }
    })
  })
}
