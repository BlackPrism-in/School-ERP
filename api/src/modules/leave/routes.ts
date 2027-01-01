import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { alertUsers } from '../alerts/alerts.js'
import { dropCoverFor, openCover } from '../timetable/routes.js'

/** Staff leave: anyone on the staff asks, the office decides. */

const idParam = z.object({ id: z.string().uuid() })
const shown = (d: string) => d.split('-').reverse().join('/')
const range = (from: string, to: string) => (from === to ? shown(from) : `${shown(from)} - ${shown(to)}`)

const columns = (tx: Tx) => tx`
  lr.id, to_char(lr.from_date, 'YYYY-MM-DD') as "fromDate", to_char(lr.to_date, 'YYYY-MM-DD') as "toDate",
  lr.reason, lr.status, lr.decision_note as "decisionNote", lr.decided_at as "decidedAt",
  lr.created_at as "createdAt", u.display_name as "decidedBy"
`

async function myStaffId(tx: Tx, userId: string): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`select id from staff where user_id = ${userId} and deleted_at is null and status = 'active'`
  return row?.id ?? null
}

export async function leaveRoutes(app: FastifyInstance) {
  app.get('/leave/mine', async (request) => {
    const { user } = request.requirePrincipal()
    return request.tx(async (tx) => {
      const staffId = await myStaffId(tx, user.userId)
      const rows = staffId
        ? await tx<Record<string, unknown>[]>`
            select ${columns(tx)} from leave_request lr left join app_user u on u.id = lr.decided_by
             where lr.staff_id = ${staffId} order by lr.from_date desc limit 100`
        : []
      return { canAsk: !!staffId, today: await schoolToday(tx), data: rows }
    })
  })

  app.post('/leave', async (request, reply) => {
    const { user } = request.requirePrincipal()
    const body = z
      .object({ fromDate: z.string().date(), toDate: z.string().date(), reason: z.string().trim().min(3).max(500) })
      .parse(request.body)
    return request.tx(async (tx) => {
      const staffId = await myStaffId(tx, user.userId)
      if (!staffId) throw forbidden('Only staff can ask for leave here.')
      if (body.toDate < body.fromDate) throw badRequest('The last day must not be before the first.')
      const today = await schoolToday(tx)
      // A sick day is often reported afterwards, but not weeks later.
      const earliest = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10)
      if (body.fromDate < earliest) throw badRequest('Leave can start at most 7 days ago. Please speak to the office.')

      const [session] = await tx<{ id: string; inside: boolean }[]>`
        select id, (${body.fromDate}::date >= start_date and ${body.toDate}::date <= end_date) as inside
          from academic_session where is_current
      `
      if (!session) throw badRequest('No current academic session.')
      if (!session.inside) throw badRequest('Those dates are outside this school year.')

      await tx`select 1 from staff where id = ${staffId} for update`
      const clash = await tx`
        select 1 from leave_request where staff_id = ${staffId} and status in ('pending', 'approved')
           and from_date <= ${body.toDate}::date and to_date >= ${body.fromDate}::date limit 1
      `
      if (clash.length) throw conflict('You already asked for leave on one of those days.', 'leave_overlap')

      const [row] = await tx<{ id: string }[]>`
        insert into leave_request (tenant_id, session_id, subject_type, staff_id, from_date, to_date, reason, requested_by)
        values (app_current_tenant(), ${session.id}, 'staff', ${staffId}, ${body.fromDate}, ${body.toDate}, ${body.reason}, ${user.userId})
        returning id
      `
      const office = await tx<{ id: string }[]>`
        select distinct ur.user_id as id from user_role ur join role r on r.id = ur.role_id
         where r.key = 'admin' and ur.user_id <> ${user.userId}
      `
      await alertUsers(tx, office.map((o) => o.id), 'leave_requested',
        { name: user.displayName, dates: range(body.fromDate, body.toDate) }, `leave:${row!.id}`)
      reply.code(201)
      return { id: row!.id, status: 'pending' }
    })
  })

  app.post('/leave/:id/cancel', async (request) => {
    const { user } = request.requirePrincipal()
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const staffId = await myStaffId(tx, user.userId)
      const [row] = await tx<{ status: string; from: string; to: string }[]>`
        select status, to_char(from_date, 'YYYY-MM-DD') as from, to_char(to_date, 'YYYY-MM-DD') as to
          from leave_request where id = ${id} and staff_id = ${staffId}::uuid for update
      `
      if (!row) throw notFound('No such request.')
      if (row.status !== 'pending' && !(row.status === 'approved' && row.from > (await schoolToday(tx)))) {
        throw conflict('This leave can no longer be cancelled here. Please speak to the office.', 'leave_settled')
      }
      await tx`update leave_request set status = 'cancelled' where id = ${id}`
      await dropCoverFor(tx, [staffId!], row.from, row.to)
      return { id, status: 'cancelled' }
    })
  })

  // ------------------------------------------------------------- office

  app.get('/leave', async (request) => {
    request.require('staff.write')
    const query = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional() }).parse(request.query)
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select ${columns(tx)}, lr.staff_id as "staffId",
               trim(st.first_name || ' ' || coalesce(st.last_name, '')) as "staffName", st.designation
          from leave_request lr
          join staff st on st.id = lr.staff_id
          left join app_user u on u.id = lr.decided_by
         where lr.subject_type = 'staff'
           and ${query.status ? tx`lr.status = ${query.status}` : tx`true`}
         order by (lr.status = 'pending') desc, lr.from_date desc limit 200
      `
      return { today: await schoolToday(tx), data: rows }
    })
  })

  app.post('/leave/:id/decide', async (request) => {
    const principal = request.require('staff.write')
    const { id } = idParam.parse(request.params)
    const body = z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() }).parse(request.body)
    if (!body.approve && (body.note ?? '').length < 3) throw badRequest('Say why, so they know what to do next.', 'reason_required')
    return request.tx(async (tx) => {
      const [row] = await tx<{ status: string; staff_id: string; user_id: string | null; from: string; to: string }[]>`
        select lr.status, lr.staff_id, st.user_id, to_char(lr.from_date, 'YYYY-MM-DD') as from, to_char(lr.to_date, 'YYYY-MM-DD') as to
          from leave_request lr join staff st on st.id = lr.staff_id
         where lr.id = ${id} and lr.subject_type = 'staff' for update of lr
      `
      if (!row) throw notFound('No such request.')
      if (row.user_id === principal.user.userId) throw forbidden('Someone else has to decide on your own leave.')
      if (row.status !== 'pending') throw conflict('This request has already been settled.', 'leave_settled')

      const status = body.approve ? 'approved' : 'rejected'
      await tx`
        update leave_request set status = ${status}, decided_by = ${principal.user.userId}, decided_at = now(),
               decision_note = ${body.note || null}
         where id = ${id}
      `
      // Reported afterwards: the days already marked absent were leave.
      if (body.approve) {
        await tx`
          update staff_attendance set status = 'leave', marked_by = ${principal.user.userId}, marked_at = clock_timestamp()
           where staff_id = ${row.staff_id} and status = 'absent' and date between ${row.from}::date and ${row.to}::date`
      }
      // They cannot cover for others on those days either.
      if (body.approve) await tx`delete from substitution where staff_id = ${row.staff_id} and date between ${row.from}::date and ${row.to}::date`
      if (row.user_id) {
        await alertUsers(tx, [row.user_id], body.approve ? 'leave_approved' : 'leave_rejected', { dates: range(row.from, row.to) }, `leave-decided:${id}`)
      }
      // Where the office goes next: the first day that needs someone.
      const [first] = body.approve ? await openCover(tx, { leaveId: id }) : []
      return { id, status, coverFrom: first?.date ?? null }
    })
  })
}
