import type { FastifyInstance } from 'fastify'
import type { Fragment } from 'postgres'
import { schoolDate } from '../../lib/school-day.js'
import type { Permission } from '../../rbac/permissions.js'
import { openPapersFor } from '../teacher/routes.js'
import { openCover } from '../timetable/routes.js'

/**
 * Real numbers for the dashboard. Every figure is scoped the same way the
 * underlying module is — a teacher's "students" count is their sections, not
 * the school — so the landing screen can never imply access the user does not
 * have.
 *
 * Figures the backend cannot yet produce are simply absent from the response
 * rather than estimated. The UI renders what it is given.
 */
export async function dashboardRoutes(app: FastifyInstance) {
  app.get('/dashboard/summary', async (request) => {
    const principal = request.requirePrincipal()

    return request.tx(async (tx) => {
      const scope = principal.scope
      const may = (permission: Permission) => principal.permissions.has(permission)
      const today = schoolDate(tx)
      const thisYear = tx`(select id from academic_session where is_current limit 1)`

      // Only their own classes or children, or everything for the office.
      const sections = scope.kind === 'sections' ? scope.sectionIds : []
      const covers = scope.kind === 'sections' ? scope.coverIds : []
      const seesClasses = scope.kind === 'all' || scope.kind === 'sections'
      const inScope = (column: Fragment, ids: string[]) =>
        scope.kind === 'all' ? tx`true` : ids.length ? tx`${column} in ${tx(ids)}` : tx`false`

      // None of these needs another's answer, so they are asked all at once:
      // one trip to the database instead of ten.
      const [[day], [session], [students], [staff], [sectionCount], [attendance], classes, [holiday], papers, [paid], [due], cover, [staffToday], [plans]] =
        await Promise.all([
          tx<{ today: string; school: string }[]>`
            select to_char(${today}, 'YYYY-MM-DD') as today, name as school from tenant where id = app_current_tenant()
          `,
          tx<{ name: string; start_date: Date; end_date: Date }[]>`
            select name, start_date, end_date from academic_session where is_current limit 1
          `,
          may('student.read')
            ? tx<{ total: number; active: number }[]>`
                select count(*)::int as total,
                       (count(*) filter (where s.status = 'active'))::int as active
                  from student s
                  left join enrolment e on e.student_id = s.id and e.session_id = ${thisYear}
                 where s.deleted_at is null
                   and ${scope.kind === 'enrolments' ? inScope(tx`e.id`, scope.enrolmentIds) : inScope(tx`e.section_id`, sections)}
              `
            : [],
          may('staff.read')
            ? tx<{ total: number }[]>`
                select count(*)::int as total from staff where deleted_at is null and status = 'active'
              `
            : [],
          seesClasses
            ? tx<{ total: number }[]>`
                select count(*)::int as total from section
                 where deleted_at is null and session_id = ${thisYear} and ${inScope(tx`id`, sections)}
              `
            : [],
          may('attendance.read') && seesClasses
            ? tx<{ sectionsMarked: number; present: number; absent: number; other: number }[]>`
                select count(distinct e.section_id)::int as "sectionsMarked",
                       (count(*) filter (where ar.status in ('present', 'late')))::int as present,
                       (count(*) filter (where ar.status = 'absent'))::int as absent,
                       (count(*) filter (where ar.status not in ('present', 'late', 'absent')))::int as other
                  from attendance_record ar
                  join enrolment e on e.id = ar.enrolment_id
                 where ar.date = ${today}
                   and ar.period_id is null
                   and ${inScope(tx`e.section_id`, sections)}
              `
            : [],
          // Class by class: what a teacher works through, and what a principal
          // checks is still missing.
          may('attendance.read') && seesClasses
            ? tx<
                { sectionId: string; className: string; sectionName: string; students: number; marked: number; present: number; absent: number }[]
              >`
                select sec.id as "sectionId", cl.name as "className", sec.name as "sectionName",
                       count(e.id)::int as students,
                       count(ar.id)::int as marked,
                       (count(ar.id) filter (where ar.status in ('present', 'late')))::int as present,
                       (count(ar.id) filter (where ar.status = 'absent'))::int as absent
                  from section sec
                  join class_level cl on cl.id = sec.class_level_id
                  join academic_session s on s.id = sec.session_id and s.is_current
                  left join enrolment e on e.section_id = sec.id and e.status = 'enrolled'
                  left join attendance_record ar
                    on ar.enrolment_id = e.id and ar.date = ${today} and ar.period_id is null
                 where sec.deleted_at is null and ${inScope(tx`sec.id`, [...sections, ...covers])}
                 group by sec.id, cl.name, cl.sort_order, sec.name
                 order by cl.sort_order, cl.name, sec.name
              `
            : [],
          // The register refuses these days, so the dashboard must not ask for it.
          tx<{ name: string }[]>`
            select h.name from holiday h
              join academic_session s on s.id = h.session_id and s.is_current
             where h.date = ${today} and h.applies_to in ('all', 'students')
             limit 1
          `,
          // Papers this person teaches that are open for marks and not finished.
          may('exam.mark') && scope.kind === 'sections' ? openPapersFor(tx, principal.user.userId) : [],
          // School-wide money figures only for people who can see all fees.
          may('fee.read') && scope.kind === 'all'
            ? tx<{ collectedToday: string; paymentsToday: number }[]>`
                select coalesce(sum(amount), 0)::numeric(12,2)::text as "collectedToday", count(*)::int as "paymentsToday"
                  from payment
                 where status = 'completed' and paid_on = ${today}
              `
            : [],
          may('fee.read') && scope.kind === 'all'
            ? tx<{ outstanding: string; overdueStudents: number }[]>`
                select coalesce(sum(balance_amount) filter (where balance_amount > 0), 0)::numeric(12,2)::text as outstanding,
                       (count(distinct enrolment_id) filter (where balance_amount > 0 and due_date < ${today}))::int as "overdueStudents"
                  from invoice_balance
              `
            : [],
          // A week ahead, for whoever arranges it.
          may('settings.manage') ? openCover(tx, { days: 7 }) : [],
          // Who on the staff is in. Approved leave counts before anyone is marked.
          may('staff.write')
            ? tx<{ total: number; marked: number; present: number; away: { name: string; leave: boolean }[]; holiday: boolean }[]>`
                select count(*)::int as total, count(d.status)::int as marked,
                       (count(*) filter (where d.status in ('present', 'late', 'half_day')))::int as present,
                       coalesce(jsonb_agg(jsonb_build_object('name', d.name, 'leave', d.status is distinct from 'absent') order by d.name)
                                filter (where d.status in ('absent', 'leave') or (d.status is null and d.on_leave)), '[]'::jsonb) as away,
                       exists (select 1 from holiday h where h.session_id = ${thisYear} and h.date = ${today} and h.applies_to in ('all', 'staff')) as holiday
                  from (
                    select trim(st.first_name || ' ' || coalesce(st.last_name, '')) as name, sa.status,
                           (st.status = 'on_leave' or exists (
                              select 1 from leave_request lr where lr.staff_id = st.id and lr.status = 'approved'
                                 and ${today} between lr.from_date and lr.to_date)) as on_leave
                      from staff st left join staff_attendance sa on sa.staff_id = st.id and sa.date = ${today}
                     where st.deleted_at is null and st.status in ('active', 'on_leave')
                       and (st.join_date is null or st.join_date <= ${today}) and (st.exit_date is null or st.exit_date >= ${today})) d
              `
            : [],
          may('staff.write')
            ? tx<{ waiting: number }[]>`
                select count(*)::int as waiting from lesson_plan where status = 'sent' and session_id = ${thisYear}
              `
            : [],
        ])

      return {
        today: day!.today,
        attendance: attendance ? { sectionsTotal: sectionCount!.total, ...attendance } : null,
        holiday: holiday ?? null,
        // `cover`: theirs for today only, for an absent colleague.
        classes: classes.map((c) => ({ ...c, cover: covers.includes(c.sectionId) })),
        coverNeeded: cover,
        staffToday: staffToday ?? null,
        plansWaiting: plans?.waiting ?? 0,
        marksToEnter: papers.filter((p) => p.left > 0),
        fees: paid && due ? { ...paid, ...due } : null,
        school: { name: day!.school },
        session: session
          ? { name: session.name, startDate: session.start_date, endDate: session.end_date }
          : null,
        students: students ?? null,
        staff: staff ?? null,
        sections: sectionCount ?? null,
        /**
         * What the API can actually serve today. The UI uses this to decide
         * what to show as live rather than hard-coding a list that drifts out
         * of step with the backend.
         */
        availableModules: ['dashboard', 'students'],
      }
    })
  })
}
