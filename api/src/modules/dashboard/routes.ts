import type { FastifyInstance } from 'fastify'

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
      const [school] = await tx<{ name: string }[]>`
        select name from tenant where id = app_current_tenant()
      `
      const [session] = await tx<{ name: string; start_date: Date; end_date: Date }[]>`
        select name, start_date, end_date from academic_session where is_current limit 1
      `

      const scope = principal.scope
      const canSeeStudents = principal.permissions.has('student.read')

      let students: { total: number; active: number } | null = null
      if (canSeeStudents) {
        const scopeClause =
          scope.kind === 'all'
            ? tx`true`
            : scope.kind === 'sections'
              ? scope.sectionIds.length
                ? tx`e.section_id in ${tx(scope.sectionIds)}`
                : tx`false`
              : scope.enrolmentIds.length
                ? tx`e.id in ${tx(scope.enrolmentIds)}`
                : tx`false`

        const [row] = await tx<{ total: string; active: string }[]>`
          select count(*) as total,
                 count(*) filter (where s.status = 'active') as active
            from student s
            left join enrolment e
              on e.student_id = s.id
             and e.session_id = (select id from academic_session where is_current limit 1)
           where s.deleted_at is null and ${scopeClause}
        `
        students = { total: Number(row!.total), active: Number(row!.active) }
      }

      let staff: { total: number } | null = null
      if (principal.permissions.has('staff.read')) {
        const [row] = await tx<{ total: string }[]>`
          select count(*) as total from staff where deleted_at is null and status = 'active'
        `
        staff = { total: Number(row!.total) }
      }

      let sections: { total: number } | null = null
      if (scope.kind === 'all' || scope.kind === 'sections') {
        const [row] = await tx<{ total: string }[]>`
          select count(*) as total from section
           where deleted_at is null
             and session_id = (select id from academic_session where is_current limit 1)
             and ${scope.kind === 'sections'
               ? scope.sectionIds.length
                 ? tx`id in ${tx(scope.sectionIds)}`
                 : tx`false`
               : tx`true`}
        `
        sections = { total: Number(row!.total) }
      }

      // "Today" is the school's calendar day, not the server's (UTC) day.
      const [todayRow] = await tx<{ today: string }[]>`
        select to_char((now() at time zone t.timezone)::date, 'YYYY-MM-DD') as today
          from tenant t where t.id = app_current_tenant()
      `
      const today = todayRow!.today

      let attendance: {
        sectionsTotal: number
        sectionsMarked: number
        present: number
        absent: number
        other: number
      } | null = null
      if (
        principal.permissions.has('attendance.read') &&
        (scope.kind === 'all' || scope.kind === 'sections') &&
        sections
      ) {
        const sectionClause =
          scope.kind === 'all'
            ? tx`true`
            : scope.sectionIds.length
              ? tx`e.section_id in ${tx(scope.sectionIds)}`
              : tx`false`
        const [row] = await tx<{ marked: string; present: string; absent: string; other: string }[]>`
          select count(distinct e.section_id) as marked,
                 count(*) filter (where ar.status in ('present', 'late')) as present,
                 count(*) filter (where ar.status = 'absent') as absent,
                 count(*) filter (where ar.status not in ('present', 'late', 'absent')) as other
            from attendance_record ar
            join enrolment e on e.id = ar.enrolment_id
           where ar.date = ${today}::date
             and ar.period_id is null
             and ${sectionClause}
        `
        attendance = {
          sectionsTotal: sections.total,
          sectionsMarked: Number(row!.marked),
          present: Number(row!.present),
          absent: Number(row!.absent),
          other: Number(row!.other),
        }
      }

      // Class by class: what a teacher works through, and what a principal
      // checks is still missing.
      let classes: {
        sectionId: string
        className: string
        sectionName: string
        students: number
        marked: number
        present: number
        absent: number
      }[] = []
      if (attendance && (scope.kind === 'all' || (scope.kind === 'sections' && scope.sectionIds.length))) {
        const rows = await tx<
          { sectionId: string; className: string; sectionName: string; students: string; marked: string; present: string; absent: string }[]
        >`
          select sec.id as "sectionId", cl.name as "className", sec.name as "sectionName",
                 count(e.id) as students,
                 count(ar.id) as marked,
                 count(ar.id) filter (where ar.status in ('present', 'late')) as present,
                 count(ar.id) filter (where ar.status = 'absent') as absent
            from section sec
            join class_level cl on cl.id = sec.class_level_id
            join academic_session s on s.id = sec.session_id and s.is_current
            left join enrolment e on e.section_id = sec.id and e.status = 'enrolled'
            left join attendance_record ar
              on ar.enrolment_id = e.id and ar.date = ${today}::date and ar.period_id is null
           where sec.deleted_at is null
             and ${scope.kind === 'sections' ? tx`sec.id in ${tx(scope.sectionIds)}` : tx`true`}
           group by sec.id, cl.name, cl.sort_order, sec.name
           order by cl.sort_order, cl.name, sec.name
        `
        classes = rows.map((r) => ({
          ...r,
          students: Number(r.students),
          marked: Number(r.marked),
          present: Number(r.present),
          absent: Number(r.absent),
        }))
      }

      // The register refuses these days, so the dashboard must not ask for it.
      const [holiday] = await tx<{ name: string }[]>`
        select h.name from holiday h
          join academic_session s on s.id = h.session_id and s.is_current
         where h.date = ${today}::date and h.applies_to in ('all', 'students')
         limit 1
      `

      // Papers this person teaches that are open for marks and not finished.
      let marksToEnter: {
        examId: string
        examName: string
        subjectName: string
        className: string
        sectionName: string
        left: number
      }[] = []
      if (principal.permissions.has('exam.mark') && scope.kind === 'sections') {
        const rows = await tx<
          { examId: string; examName: string; subjectName: string; className: string; sectionName: string; left: string }[]
        >`
          select ex.id as "examId", ex.name as "examName", sub.name as "subjectName",
                 cl.name as "className", sec.name as "sectionName",
                 count(e.id) filter (where m.id is null) as "left"
            from teaching_assignment ta
            join staff st on st.id = ta.staff_id and st.user_id = ${principal.user.userId}
            join academic_session s on s.id = ta.session_id and s.is_current
            join section sec on sec.id = ta.section_id and sec.deleted_at is null
            join class_level cl on cl.id = sec.class_level_id
            join exam ex on ex.class_level_id = sec.class_level_id
                        and ex.session_id = ta.session_id and ex.status = 'mark_entry'
            join exam_subject es on es.exam_id = ex.id and es.subject_id = ta.subject_id
            join subject sub on sub.id = es.subject_id
            join enrolment e on e.section_id = sec.id and e.status = 'enrolled'
            join student stu on stu.id = e.student_id and stu.deleted_at is null
            left join mark m on m.enrolment_id = e.id and m.exam_subject_id = es.id
           group by ex.id, sub.name, cl.name, cl.sort_order, sec.name
          having count(e.id) filter (where m.id is null) > 0
           order by cl.sort_order, sec.name, sub.name
        `
        marksToEnter = rows.map((r) => ({ ...r, left: Number(r.left) }))
      }

      // School-wide money figures only for people who can see all fees.
      let fees: {
        collectedToday: string
        paymentsToday: number
        outstanding: string
        overdueStudents: number
      } | null = null
      if (principal.permissions.has('fee.read') && scope.kind === 'all') {
        const [paid] = await tx<{ total: string; count: string }[]>`
          select coalesce(sum(amount), 0)::numeric(12,2)::text as total, count(*) as count
            from payment
           where status = 'completed' and paid_on = ${today}::date
        `
        const [due] = await tx<{ outstanding: string; overdue: string }[]>`
          select coalesce(sum(balance_amount) filter (where balance_amount > 0), 0)::numeric(12,2)::text as outstanding,
                 count(distinct enrolment_id) filter (where balance_amount > 0 and due_date < ${today}::date) as overdue
            from invoice_balance
        `
        fees = {
          collectedToday: paid!.total,
          paymentsToday: Number(paid!.count),
          outstanding: due!.outstanding,
          overdueStudents: Number(due!.overdue),
        }
      }

      return {
        today,
        attendance,
        holiday: holiday ? { name: holiday.name } : null,
        classes,
        marksToEnter,
        fees,
        school: school ? { name: school.name } : null,
        session: session
          ? { name: session.name, startDate: session.start_date, endDate: session.end_date }
          : null,
        students,
        staff,
        sections,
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
