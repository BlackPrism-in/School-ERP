import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { forbidden, notFound } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { assertSchoolWide } from '../../rbac/scope.js'
import type { Tx } from '../../db/client.js'

/**
 * How a school year is going, month by month: the money coming in, what is
 * still owed, and how many children are in class. Each half is shown to
 * whoever may see that record for the whole school.
 */

/** Below this a school usually speaks to the family. The report marks it too. */
export const LOW_ATTENDANCE = 75

type Year = { id: string; name: string; from: string; to: string; current: boolean }

export async function reportRoutes(app: FastifyInstance) {
  app.get('/reports/trends', async (request) => {
    const principal = request.requirePrincipal()
    assertSchoolWide(principal.scope)
    const seesFees = principal.permissions.has('fee.read')
    const seesAttendance = principal.permissions.has('attendance.read')
    if (!seesFees && !seesAttendance) throw forbidden('Only the school office can see this.')
    const query = z.object({ sessionId: z.string().uuid().optional() }).parse(request.query)

    return request.tx(async (tx) => {
      const [today, years] = await Promise.all([
        schoolToday(tx),
        tx<Year[]>`
          select id, name, to_char(start_date, 'YYYY-MM-DD') as from, to_char(end_date, 'YYYY-MM-DD') as to, is_current as current
            from academic_session order by start_date desc
        `,
      ])
      const year = query.sessionId ? years.find((y) => y.id === query.sessionId) : years.find((y) => y.current)
      if (!year) throw notFound('No such school year.')
      const before = years.find((y) => y.to < year.from) ?? null

      const [fees, attendance] = await Promise.all([
        seesFees ? feeTrend(tx, year, before, today) : null,
        seesAttendance ? attendanceTrend(tx, year, today) : null,
      ])
      return { today, year, years: years.map(({ id, name, current }) => ({ id, name, current })), fees, attendance }
    })
  })
}

async function feeTrend(tx: Tx, year: Year, before: Year | null, today: string) {
  const [months, late, [earlier]] = await Promise.all([
    // What came in counts on the day it was paid, whatever it was for. What fell due counts in the month of its due date.
    tx<{ month: string; collected: string; payments: number; due: string; paid: string; unpaid: string }[]>`
      with b as (
        select date_trunc('month', due_date) as m, sum(net_amount) as due, sum(paid_amount) as paid, sum(balance_amount) as unpaid
          from invoice_balance where due_date between ${year.from}::date and ${year.to}::date group by 1
      ), p as (
        select date_trunc('month', paid_on) as m, sum(amount) as collected, count(*)::int as payments
          from payment where status = 'completed' and paid_on between ${year.from}::date and ${year.to}::date group by 1
      )
      select to_char(y.m, 'YYYY-MM') as month, coalesce(p.collected, 0)::numeric(14,2)::text as collected, coalesce(p.payments, 0) as payments,
             coalesce(b.due, 0)::numeric(14,2)::text as due, coalesce(b.paid, 0)::numeric(14,2)::text as paid, coalesce(b.unpaid, 0)::numeric(14,2)::text as unpaid
        from generate_series(date_trunc('month', ${year.from}::date), ${year.to}::date, interval '1 month') as y(m)
        left join b on b.m = y.m left join p on p.m = y.m
       order by y.m
    `,
    // What is owed today, whichever year it is from. Nothing to say about a year that is over.
    year.current
      ? tx<{ late: 'not_due' | 'to_30' | 'to_90' | 'over_90'; amount: string; students: number }[]>`
          select late, sum(balance_amount)::numeric(14,2)::text as amount, count(distinct student_id)::int as students
            from (select b.balance_amount, e.student_id,
                         case when b.due_date >= ${today}::date then 'not_due' when b.due_date >= ${today}::date - 30 then 'to_30'
                              when b.due_date >= ${today}::date - 90 then 'to_90' else 'over_90' end as late
                    from invoice_balance b join enrolment e on e.id = b.enrolment_id where b.balance_amount > 0) x
           group by late
        `
      : [],
    // The same stretch of the year before, so April is not set against a whole year.
    before
      ? tx<{ collected: string; any: boolean }[]>`
          select coalesce(sum(amount) filter (where paid_on <= ${before.from}::date + (least(${today}::date, ${year.to}::date) - ${year.from}::date)), 0)::numeric(14,2)::text as collected,
                 count(*) > 0 as any
            from payment where status = 'completed' and paid_on between ${before.from}::date and ${before.to}::date
        `
      : [],
  ])
  const [sums] = await tx<{ collected: string; owed: string; late: string; difference: string }[]>`
    select (select coalesce(sum(x), 0) from unnest(${months.map((m) => m.collected)}::numeric[]) x)::numeric(14,2)::text as collected,
           (select coalesce(sum(x), 0) from unnest(${late.map((l) => l.amount)}::numeric[]) x)::numeric(14,2)::text as owed,
           (select coalesce(sum(x), 0) from unnest(${late.filter((l) => l.late !== 'not_due').map((l) => l.amount)}::numeric[]) x)::numeric(14,2)::text as late,
           ((select coalesce(sum(x), 0) from unnest(${months.map((m) => m.collected)}::numeric[]) x) - ${earlier?.collected ?? '0'}::numeric)::numeric(14,2)::text as difference
  `
  const order = ['not_due', 'to_30', 'to_90', 'over_90'] as const
  return {
    months,
    collected: sums!.collected,
    before: before && earlier?.any ? { name: before.name, collected: earlier.collected, difference: sums!.difference } : null,
    unpaid: year.current
      ? { total: sums!.owed, late: sums!.late, parts: order.map((k) => late.find((l) => l.late === k) ?? { late: k, amount: '0.00', students: 0 }) }
      : null,
  }
}

async function attendanceTrend(tx: Tx, year: Year, today: string) {
  // As in the attendance report: a half day is half, and leave is not counted either way.
  const rows = await tx<{ kind: 'month' | 'class' | 'all'; month: string | null; section: string | null; name: string | null; percentage: number | null; recent: number | null; days: number; low: number; students: number }[]>`
    with r as materialized (
      select ar.enrolment_id, date_trunc('month', ar.date) as m,
             sum(case ar.status when 'present' then 1 when 'late' then 1 when 'half_day' then 0.5 else 0 end) as credited,
             count(*) filter (where ar.status in ('present', 'late', 'half_day', 'absent')) as counted,
             sum(case when ar.date <= ${today}::date - 30 then 0 when ar.status in ('present', 'late') then 1 when ar.status = 'half_day' then 0.5 else 0 end) as recent_credited,
             count(*) filter (where ar.date > ${today}::date - 30 and ar.status in ('present', 'late', 'half_day', 'absent')) as recent_counted
        from attendance_record ar
       where ar.session_id = ${year.id} and ar.period_id is null
       group by 1, 2
    ), s as materialized (
      select r.*, e.section_id, e.status from r join enrolment e on e.id = r.enrolment_id join student st on st.id = e.student_id and st.deleted_at is null
    ), child as (
      select section_id, enrolment_id, sum(credited) / nullif(sum(counted), 0) * 100 as pct from s where status <> 'withdrawn' and status <> 'transferred' group by 1, 2
    ), lows as (
      select section_id, count(*) filter (where pct < ${LOW_ATTENDANCE})::int as low, count(*)::int as students from child group by rollup (section_id)
    ), days as (
      select date_trunc('month', date) as m, count(distinct date)::int as days
        from attendance_record where session_id = ${year.id} and period_id is null group by 1
    )
    select 'month' as kind, to_char(m.m, 'YYYY-MM') as month, null::uuid as section, null as name,
           round(t.pct, 1)::float8 as percentage, null::float8 as recent, coalesce(d.days, 0) as days, 0 as low, 0 as students, 0 as at
      from (select generate_series(date_trunc('month', ${year.from}::date), ${year.to}::date, interval '1 month') as m) m
      left join (select s.m, sum(credited) / nullif(sum(counted), 0) * 100 as pct from s group by 1) t on t.m = m.m
      left join days d on d.m = m.m
    union all
    select 'class', null, sec.id, cl.name || ' ' || sec.name, round(t.pct, 1)::float8, round(t.recent, 1)::float8, 0, coalesce(l.low, 0), coalesce(l.students, 0), cl.sort_order
      from section sec join class_level cl on cl.id = sec.class_level_id
      join (select section_id, sum(credited) / nullif(sum(counted), 0) * 100 as pct, sum(recent_credited) / nullif(sum(recent_counted), 0) * 100 as recent from s group by 1) t on t.section_id = sec.id
      left join lows l on l.section_id = sec.id
    union all
    select 'all', null, null, null, round(sum(credited) / nullif(sum(counted), 0) * 100, 1)::float8, round(sum(recent_credited) / nullif(sum(recent_counted), 0) * 100, 1)::float8, 0,
           coalesce((select low from lows where section_id is null), 0), coalesce((select students from lows where section_id is null), 0), 0
      from s
    order by kind, month, at, name
  `
  const all = rows.find((r) => r.kind === 'all')!
  return {
    percentage: all.percentage,
    recent: year.current ? all.recent : null,
    low: { below: LOW_ATTENDANCE, students: all.low, of: all.students },
    months: rows.filter((r) => r.kind === 'month').map((r) => ({ month: r.month!, percentage: r.percentage, days: r.days })),
    classes: rows.filter((r) => r.kind === 'class').map((r) => ({ sectionId: r.section!, name: r.name!, percentage: r.percentage, recent: year.current ? r.recent : null, low: r.low, students: r.students })),
  }
}
