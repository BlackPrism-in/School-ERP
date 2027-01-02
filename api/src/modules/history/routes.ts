import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { notFound } from '../../lib/errors.js'
import { loadNames } from './names.js'
import { AREAS, changesOf, eventDetail, PRIVATE, QUIET, sentence, SIGN_INS, THINGS, titleOf, weightOf, type Data, type Verb } from './words.js'

/**
 * Who changed what. Everything one person saved in one go shares a moment (the
 * database stamps entries with the start of the transaction), so a register of
 * forty children is one line here, opened to see each child.
 */
const PAGE = 40
const MOST = 200
const AREA_KEYS = ['all', ...AREAS.map(([key]) => key), 'signins', 'private'] as const
// Sent to the database as text: as a time, the driver would cut it to milliseconds.
// Turned into a time in a sub-query: done inside the condition, the walls
// between schools would keep Postgres from using its index.
const moment = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/)
const filters = z.object({
  what: z.enum(AREA_KEYS).default('all'),
  who: z.string().uuid().optional(),
  day: z.string().date().optional(),
  studentId: z.string().uuid().optional(),
})
type Filters = z.infer<typeof filters>

const ROLE = { superadmin: 'Super admin', admin: 'Principal', accountant: 'Accountant', teacher: 'Teacher', student: 'Student', guardian: 'Parent' } as const
const STAMP = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
// Marking a record as deleted is how most things are removed here.
const verb = (tx: Tx) => tx`
  case when a.action = 'update' and a.before_data ->> 'deleted_at' is null and a.after_data ->> 'deleted_at' is not null then 'delete'
       when a.action = 'update' and a.before_data ->> 'deleted_at' is not null and a.after_data ->> 'deleted_at' is null then 'insert'
       else a.action end`

const sameSave = (tx: Tx) => tx`o.entity_type = a.entity_type and o.entity_id = a.entity_id and o.created_at = a.created_at`
// A new bill is written empty and filled in a moment later, in the same save.
// To a reader that is one thing, "added", with what it held at the end.
const notFinishing = (tx: Tx) => tx`
  not (a.action = 'update' and a.after_data ->> 'deleted_at' is null
       and exists (select 1 from audit_log o where ${sameSave(tx)} and o.action = 'insert'))`
const finished = (tx: Tx) => tx`
  case when a.action = 'insert' then coalesce(
    (select o.after_data from audit_log o where ${sameSave(tx)} and o.action = 'update' order by o.id desc limit 1), a.after_data)
  else a.after_data end`

/** Entries written before 2 Jan 2027 kept their note as a piece of text. */
function asData(value: unknown): Data | null {
  if (typeof value === 'string') {
    try { return asData(JSON.parse(value)) } catch { return null }
  }
  return value && typeof value === 'object' ? (value as Data) : null
}

/** Returns a function: a piece of a query that is awaited runs by itself. */
async function wanted(tx: Tx, f: Filters) {
  const events = f.what === 'signins' ? Object.keys(SIGN_INS) : f.what === 'private' ? Object.keys(PRIVATE) : null
  const types = f.what === 'all' || events ? null : Object.entries(THINGS).filter(([, t]) => t.area === f.what).map(([type]) => type)
  let about = () => tx`true`
  const child = f.studentId
  if (child) {
    // What hangs off the child at one remove: a parent, a waiver, a reversal, a corrected mark in the register.
    const [near] = await tx<{ enrolments: string[]; others: string[] }[]>`
      with mine as (select id from enrolment where student_id = ${child})
      select array(select id::text from mine) as enrolments, array(
        select guardian_id::text from student_guardian where student_id = ${child}
        union all select w.id::text from fine_waiver w join invoice i on i.id = w.invoice_id where i.enrolment_id in (select id from mine)
        union all select r.id::text from payment_reversal r join payment p on p.id = r.payment_id where p.enrolment_id in (select id from mine)
        union all select c.id::text from attendance_correction c join attendance_record r on r.id = c.attendance_record_id where r.enrolment_id in (select id from mine)
      ) as others`
    about = () => tx`(a.about_student = ${child} or a.about_enrolment = any(${near!.enrolments}::text[])
      or (a.entity_type in ('guardian', 'fine_waiver', 'payment_reversal', 'attendance_correction') and a.entity_id = any(${near!.others}::text[])))`
  }
  return () => tx`
    ${events ? tx`a.action = any(${events}::text[])` : tx`a.action in ('insert', 'update', 'delete')
      and not (a.action = 'update' and a.before_data - ${QUIET}::text[] = a.after_data - ${QUIET}::text[])`}
    and ${types ? tx`a.entity_type = any(${types}::text[])` : tx`true`}
    and ${f.who ? tx`a.actor_user_id = ${f.who}` : tx`true`}
    and ${f.day ? tx`a.created_at >= (select ${f.day}::date::timestamp at time zone timezone from tenant where id = app_current_tenant())
      and a.created_at < (select (${f.day}::date + 1)::timestamp at time zone timezone from tenant where id = app_current_tenant())` : tx`true`}
    and ${about()}`
}

async function timeZoneOf(tx: Tx) {
  const [row] = await tx<{ timezone: string }[]>`select timezone from tenant where id = app_current_tenant()`
  return row!.timezone
}

export async function historyRoutes(app: FastifyInstance) {
  app.get('/history', async (request) => {
    request.require('audit.read')
    const q = filters.extend({ before: moment.optional() }).parse(request.query)
    return request.tx(async (tx) => {
      const where = await wanted(tx, q)
      const timeZone = await timeZoneOf(tx)
      let student: { id: string; name: string } | null = null
      if (q.studentId) {
        const [found] = await tx<{ id: string; name: string }[]>`select id, trim(first_name || ' ' || coalesce(last_name, '')) as name from student where id = ${q.studentId}`
        if (!found) throw notFound('That student is not in the records.')
        student = found
      }
      // Steps from one save to the next through the index, so a save of two
      // thousand bills costs no more to pass than a save of one.
      const moments = await tx<{ at: string }[]>`
        with recursive step(t) as (
          (select a.created_at from audit_log a where ${where()} and ${q.before ? tx`a.created_at < (select ${q.before}::text::timestamptz)` : tx`true`}
            order by a.created_at desc limit 1)
          union all
          select (select a.created_at from audit_log a where ${where()} and a.created_at < step.t order by a.created_at desc limit 1) from step where step.t is not null
        )
        select to_char(t at time zone 'UTC', ${STAMP}) as at from step where t is not null limit ${PAGE}`
      const parts = moments.length ? await tx<{ at: string; byId: string | null; label: string | null; type: string; verb: string; count: number; entityId: string | null; data: unknown }[]>`
        select to_char(a.created_at at time zone 'UTC', ${STAMP}) as at, a.actor_user_id as "byId", max(a.actor_label) as label, a.entity_type as type, ${verb(tx)} as verb,
               count(*)::int as count, (array_agg(a.entity_id order by a.id))[1] as "entityId", (array_agg(coalesce(a.after_data, a.before_data) order by a.id))[1] as data
          from audit_log a
         where ${where()} and ${notFinishing(tx)} and a.created_at = any(array(select unnest(${moments.map((m) => m.at)}::text[])::timestamptz))
         group by a.created_at, a.actor_user_id, a.entity_type, 5
         order by a.created_at desc, a.actor_user_id` : []

      const event = (p: { verb: string }) => SIGN_INS[p.verb] ?? PRIVATE[p.verb]
      const firsts = parts.map((p) => ({ ...p, data: asData(p.data) }))
      const people = [...firsts.flatMap((p) => p.byId ?? []), ...firsts.flatMap((p) => (event(p) && p.type === 'app_user' && p.entityId ? p.entityId : []))]
      const names = await loadNames(tx, firsts.map((p) => p.data), { user: people, student: firsts.flatMap((p) => (event(p) && p.type === 'student' && p.entityId ? p.entityId : [])) })
      const roles = new Map((await tx<{ id: string; key: keyof typeof ROLE }[]>`
        select ur.user_id as id, (array_agg(r.key order by array_position(${Object.keys(ROLE)}::text[], r.key)))[1] as key
          from user_role ur join role r on r.id = ur.role_id where ur.user_id = any(${people}::uuid[]) group by ur.user_id`).map((r) => [r.id, ROLE[r.key]]))

      const bySave = new Map<string, typeof firsts>()
      for (const p of firsts) {
        const key = `${p.at} ${p.byId}`
        bySave.set(key, [...(bySave.get(key) ?? []), p])
      }
      return {
        student,
        areas: [['all', 'All changes'], ...AREAS, ['signins', 'Sign-ins'], ['private', 'Private details opened']].map(([key, label]) => ({ key, label })),
        people: await tx<{ id: string; name: string }[]>`
          select u.id, u.display_name as name from app_user u
           where u.deleted_at is null and exists (select 1 from user_role ur join role r on r.id = ur.role_id where ur.user_id = u.id and r.key not in ('student', 'guardian'))
           order by u.display_name`,
        next: moments.length === PAGE ? moments.at(-1)!.at : null,
        data: [...bySave.values()].map((found) => {
          const s = { ...found[0]!, label: found.find((p) => p.label)?.label ?? null }
          const mine = [...found].sort((a, b) => weightOf(a.type) - weightOf(b.type))
          const isEvent = mine.some(event)
          return {
            at: s.at,
            byId: s.byId,
            // No person behind it: a timer or the payment service, or someone who never got in.
            by: s.label ?? (s.byId ? names.get(s.byId) : null) ?? (isEvent ? 'Not signed in' : 'EduNova, by itself'),
            role: s.byId ? (roles.get(s.byId) ?? null) : null,
            canOpen: !isEvent,
            parts: mine.map((p) => event(p)
              ? { text: event(p)!, about: [p.entityId && p.entityId !== s.byId ? names.get(p.entityId) : '', eventDetail(p.data)].filter(Boolean).join(', '), more: p.count - 1 }
              : { text: sentence(p.type, p.verb as Verb, p.count), about: titleOf(p.type, p.data ?? {}, names, timeZone), more: p.count - 1 }),
          }
        }),
      }
    })
  })

  /** One save, record by record: what it said before and what it says now. */
  app.get('/history/save', async (request) => {
    request.require('audit.read')
    const q = filters.extend({ at: moment, by: z.string().uuid().optional() }).parse(request.query)
    return request.tx(async (tx) => {
      const where = await wanted(tx, q)
      const timeZone = await timeZoneOf(tx)
      const rows = await tx<{ id: string; type: string; verb: Verb; before: unknown; after: unknown; total: number }[]>`
        select a.id::text, a.entity_type as type, ${verb(tx)} as verb, a.before_data as before, ${finished(tx)} as after, count(*) over ()::int as total
          from audit_log a
         where ${where()} and ${notFinishing(tx)} and a.created_at = (select ${q.at}::text::timestamptz) and a.actor_user_id is not distinct from ${q.by ?? null}::uuid
         order by array_position(${Object.keys(THINGS)}::text[], a.entity_type), a.id limit ${MOST}`
      if (!rows.length) throw notFound('That change is not in the records.')
      const read = rows.map((r) => ({ ...r, before: asData(r.before), after: asData(r.after) }))
      const names = await loadNames(tx, read.flatMap((r) => [r.before, r.after]))
      return {
        total: rows[0]!.total,
        data: read.map((r) => ({
          id: r.id,
          verb: r.verb,
          text: sentence(r.type, r.verb, 1),
          about: titleOf(r.type, r.after ?? r.before ?? {}, names, timeZone),
          changes: changesOf(r.type, r.verb, r.before, r.after, names, timeZone),
        })),
      }
    })
  })
}
