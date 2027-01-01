import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { alertUsers } from '../alerts/alerts.js'
import type { Tx } from '../../db/client.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import type { Principal } from '../../plugins/context.js'

const audienceSchema = z
  .array(
    z.object({
      type: z.enum(['everyone', 'role', 'class_level', 'section', 'student']),
      roleKey: z.string().max(40).optional(),
      classLevelId: z.string().uuid().optional(),
      sectionId: z.string().uuid().optional(),
      studentId: z.string().uuid().optional(),
    }),
  )
  .min(1)
  .max(50)

const noticeInput = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(20_000),
  category: z.string().trim().max(40).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  publishAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional(),
  audiences: audienceSchema,
})

/** Not plain .partial(): Zod would fill in the default and reset the priority on every edit. */
const noticePatch = noticeInput.extend({ priority: noticeInput.shape.priority.unwrap() }).partial()

/**
 * Resolves the set of audience keys that make a notice visible to this user.
 *
 * Computed per request rather than stored, because a student changing section
 * must immediately stop seeing their old class's notices — and a stored
 * subscription list would quietly keep showing them.
 */
async function audienceKeysFor(tx: Tx, principal: Principal) {
  const roleIds = await tx<{ id: string }[]>`
    select r.id from user_role ur join role r on r.id = ur.role_id
     where ur.user_id = ${principal.user.userId}
  `

  // Sections the user belongs to: taught (teacher) or enrolled in
  // (student / guardian's children).
  const rows = await tx<{ section_id: string; class_level_id: string; student_id: string }[]>`
    select distinct e.section_id, e.class_level_id, e.student_id
      from enrolment e
      join academic_session s on s.id = e.session_id and s.is_current
     where e.student_id in (
             select st.id from student st where st.user_id = ${principal.user.userId}
             union
             select sg.student_id from student_guardian sg
               join guardian g on g.id = sg.guardian_id
              where g.user_id = ${principal.user.userId}
           )
    union
    select distinct ta.section_id, sec.class_level_id, null::uuid
      from teaching_assignment ta
      join section sec on sec.id = ta.section_id
      join staff st on st.id = ta.staff_id
      join academic_session s on s.id = ta.session_id and s.is_current
     where st.user_id = ${principal.user.userId}
    union
    select sec.id, sec.class_level_id, null::uuid
      from section sec
      join staff st on st.id = sec.class_teacher_id
      join academic_session s on s.id = sec.session_id and s.is_current
     where st.user_id = ${principal.user.userId} and sec.deleted_at is null
  `

  return {
    roleIds: roleIds.map((r) => r.id),
    sectionIds: [...new Set(rows.map((r) => r.section_id).filter(Boolean))],
    classIds: [...new Set(rows.map((r) => r.class_level_id).filter(Boolean))],
    studentIds: [...new Set(rows.map((r) => r.student_id).filter(Boolean))],
  }
}

/** The office writes to anyone and looks after every notice. */
export const isOffice = (p: Principal) => p.permissions.has('notice.write') && p.scope.kind === 'all'

/** A teacher writes only to classes they teach, one section at a time. */
function assertAudiencesInScope(principal: Principal, audiences: z.infer<typeof audienceSchema>) {
  if (principal.scope.kind === 'all') return
  const mine = principal.scope.kind === 'sections' ? principal.scope.sectionIds : []
  if (!audiences.every((a) => a.type === 'section' && a.sectionId && mine.includes(a.sectionId))) {
    throw forbidden('You can only send notices to the classes you teach.')
  }
}

/** Loads a notice this person may change: the office any, everyone else their own. */
export async function loadEditable(tx: Tx, principal: Principal, id: string) {
  const [notice] = await tx<{ status: string; created_by: string }[]>`
    select status, created_by from notice where id = ${id}
  `
  if (!notice) throw notFound('No such notice.')
  if (!isOffice(principal) && notice.created_by !== principal.user.userId) {
    throw forbidden('You can only change notices you wrote.')
  }
  return notice
}

/** Published, in its window, and addressed to one of this person's audiences. */
function addressedTo(tx: Tx, keys: Awaited<ReturnType<typeof audienceKeysFor>>) {
  return tx`
    n.status = 'published'
    and n.publish_at <= now()
    and (n.expires_at is null or n.expires_at > now())
    and exists (
      select 1 from notice_audience na
       where na.notice_id = n.id
         and (
           na.audience_type = 'everyone'
           or (na.audience_type = 'role' and na.role_id = any(${keys.roleIds}::uuid[]))
           or (na.audience_type = 'class_level' and na.class_level_id = any(${keys.classIds}::uuid[]))
           or (na.audience_type = 'section' and na.section_id = any(${keys.sectionIds}::uuid[]))
           or (na.audience_type = 'student' and na.student_id = any(${keys.studentIds}::uuid[]))
         )
    )
  `
}

export async function noticeRoutes(app: FastifyInstance) {
  /**
   * GET /notices — the feed. The office sees everything including drafts;
   * everyone else sees published notices addressed to them, within their
   * publish/expiry window, plus whatever they wrote themselves.
   */
  app.get('/notices', async (request) => {
    const principal = request.require('notice.read')
    const query = z
      .object({
        status: z.enum(['draft', 'published', 'archived']).optional(),
        unreadOnly: z.coerce.boolean().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(50).default(20),
      })
      .parse(request.query)

    const office = isOffice(principal)
    const userId = principal.user.userId

    return request.tx(async (tx) => {
      const keys = await audienceKeysFor(tx, principal)
      const visibility = office ? tx`true` : tx`((${addressedTo(tx, keys)}) or n.created_by = ${userId})`

      const rows = await tx<Record<string, unknown>[]>`
        select n.id, n.title, n.category, n.priority, n.status,
               n.publish_at as "publishAt", n.expires_at as "expiresAt",
               left(n.body, 240) as excerpt,
               length(n.body) > 240 as truncated,
               u.display_name as "createdBy",
               (nr.user_id is not null or n.created_by = ${userId}) as read,
               (${office} or (${principal.permissions.has('notice.write')} and n.created_by = ${userId})) as "canEdit",
               count(*) over () as "totalCount"
          from notice n
          left join app_user u on u.id = n.created_by
          left join notice_read nr on nr.notice_id = n.id and nr.user_id = ${principal.user.userId}
         where ${query.status ? tx`n.status = ${query.status}` : tx`n.status <> 'archived'`}
           and ${query.unreadOnly ? tx`nr.user_id is null and n.created_by <> ${userId}` : tx`true`}
           and ${visibility}
         order by
           case n.priority when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
           n.publish_at desc
         limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}
      `

      return {
        data: rows.map(({ totalCount, ...r }) => r),
        page: query.page,
        pageSize: query.pageSize,
        total: rows.length ? Number(rows[0]!.totalCount) : 0,
        /** This server can say who was alerted. */
        alertLog: true,
      }
    })
  })

  app.get('/notices/:id', async (request) => {
    const principal = request.require('notice.read')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const office = isOffice(principal)
    const userId = principal.user.userId

    return request.tx(async (tx) => {
      const [notice] = await tx<(Record<string, unknown> & { createdById: string })[]>`
        select n.id, n.title, n.body, n.category, n.priority, n.status,
               n.publish_at as "publishAt", n.expires_at as "expiresAt",
               u.display_name as "createdBy", n.created_by as "createdById",
               n.created_at as "createdAt"
          from notice n
          left join app_user u on u.id = n.created_by
         where n.id = ${id}
      `
      if (!notice) throw notFound('No such notice.')

      const own = notice.createdById === userId
      if (!office && !own) {
        const keys = await audienceKeysFor(tx, principal)
        const [visible] = await tx<{ ok: boolean }[]>`
          select true as ok from notice n where n.id = ${id} and ${addressedTo(tx, keys)}
        `
        if (!visible) throw forbidden('That notice is not addressed to you.')

        // Reading it marks it read; that is the whole point of read receipts.
        await tx`
          insert into notice_read (notice_id, user_id, tenant_id)
          values (${id}, ${principal.user.userId}, app_current_tenant())
          on conflict do nothing
        `
      }

      const audiences = await tx<Record<string, unknown>[]>`
        select na.audience_type as "type", r.key as "roleKey", cl.name as "className",
               sec.name as "sectionName", st.first_name as "studentName"
          from notice_audience na
          left join role r on r.id = na.role_id
          left join class_level cl on cl.id = na.class_level_id
          left join section sec on sec.id = na.section_id
          left join student st on st.id = na.student_id
         where na.notice_id = ${id}
      `

      const canEdit = office || (own && principal.permissions.has('notice.write'))
      let readCount: number | null = null
      if (canEdit) {
        const [row] = await tx<{ n: string }[]>`
          select count(*) as n from notice_read where notice_id = ${id}
        `
        readCount = Number(row!.n)
      }

      const { createdById: _, ...shown } = notice
      return { ...shown, audiences, readCount, canEdit }
    })
  })

  app.post('/notices', async (request, reply) => {
    const principal = request.require('notice.write')
    const body = noticeInput.parse(request.body)
    assertAudiencesInScope(principal, body.audiences)

    if (body.expiresAt && body.publishAt && body.expiresAt <= body.publishAt) {
      throw badRequest('The notice must expire after it is published.')
    }

    return request.tx(async (tx) => {
      const [session] = await tx<{ id: string }[]>`
        select id from academic_session where is_current limit 1
      `
      if (!session) throw badRequest('No current academic session.')

      const [notice] = await tx<{ id: string }[]>`
        insert into notice (tenant_id, session_id, title, body, category, priority,
                            publish_at, expires_at, status, created_by)
        values (app_current_tenant(), ${session.id}, ${body.title}, ${body.body},
                ${body.category ?? 'general'}, ${body.priority},
                ${body.publishAt ?? new Date().toISOString()}, ${body.expiresAt ?? null},
                'draft', ${principal.user.userId})
        returning id
      `

      await insertAudiences(tx, notice!.id, body.audiences)

      reply.code(201)
      return { id: notice!.id, status: 'draft' }
    })
  })

  app.patch('/notices/:id', async (request) => {
    const principal = request.require('notice.write')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = noticePatch.parse(request.body)
    if (body.audiences) assertAudiencesInScope(principal, body.audiences)

    return request.tx(async (tx) => {
      await loadEditable(tx, principal, id)

      const patch: Record<string, unknown> = {}
      if (body.title !== undefined) patch.title = body.title
      if (body.body !== undefined) patch.body = body.body
      if (body.category !== undefined) patch.category = body.category
      if (body.priority !== undefined) patch.priority = body.priority
      if (body.publishAt !== undefined) patch.publish_at = body.publishAt
      if (body.expiresAt !== undefined) patch.expires_at = body.expiresAt

      if (Object.keys(patch).length) {
        await tx`update notice set ${tx(patch)} where id = ${id}`
      }
      if (body.audiences) {
        await tx`delete from notice_audience where notice_id = ${id}`
        await insertAudiences(tx, id, body.audiences)
      }

      return { id, updated: true }
    })
  })

  /**
   * Publishing is a distinct act from saving. A draft is invisible; once
   * published it is addressed to real families, so it needs its own click.
   */
  app.post('/notices/:id/publish', async (request) => {
    const principal = request.require('notice.write')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)

    return request.tx(async (tx) => {
      const notice = await loadEditable(tx, principal, id)
      if (notice.status === 'published') return { id, status: 'published', alreadyPublished: true }
      if (notice.status === 'archived') throw badRequest('Archived notices cannot be republished.')

      const [audiences] = await tx<{ n: string }[]>`
        select count(*) as n from notice_audience where notice_id = ${id}
      `
      if (Number(audiences!.n) === 0) {
        throw badRequest('Choose who this notice is for before publishing.', 'no_audience')
      }

      await tx`
        update notice set status = 'published', published_by = ${principal.user.userId}
         where id = ${id}
      `
      const [sent] = await tx<{ title: string; publish_at: Date; priority: string }[]>`select title, publish_at, priority from notice where id = ${id}`
      const readers = (await readersOf(tx, id)).filter((userId) => userId !== principal.user.userId)
      await alertUsers(tx, readers, 'notice', { title: sent!.title }, `notice:${id}`, sent!.publish_at, sent!.priority === 'urgent')
      return { id, status: 'published' }
    })
  })

  app.delete('/notices/:id', async (request) => {
    const principal = request.require('notice.write')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)

    return request.tx(async (tx) => {
      await loadEditable(tx, principal, id)
      await tx`update notice set status = 'archived' where id = ${id}`
      await tx`delete from alert where outcome is null and dedupe_key = ${`notice:${id}`}`
      return { id, status: 'archived' }
    })
  })

  app.post('/notices/:id/read', async (request) => {
    const principal = request.require('notice.read')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)

    return request.tx(async (tx) => {
      await tx`
        insert into notice_read (notice_id, user_id, tenant_id)
        values (${id}, ${principal.user.userId}, app_current_tenant())
        on conflict do nothing
      `
      return { id, read: true }
    })
  })
}

/** Everyone a notice is addressed to: the reverse of audienceKeysFor, without families who have left. */
async function readersOf(tx: Tx, noticeId: string): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    with belongs as (
      select st.user_id, e.section_id, e.class_level_id, st.id as student_id
        from enrolment e
        join academic_session s on s.id = e.session_id and s.is_current and e.status not in ('transferred', 'withdrawn')
        join student st on st.id = e.student_id and st.deleted_at is null
      union all
      select g.user_id, e.section_id, e.class_level_id, e.student_id
        from enrolment e
        join academic_session s on s.id = e.session_id and s.is_current and e.status not in ('transferred', 'withdrawn')
        join student_guardian sg on sg.student_id = e.student_id
        join guardian g on g.id = sg.guardian_id and g.deleted_at is null
      union all
      select sf.user_id, sec.id, sec.class_level_id, null
        from section sec
        join academic_session s on s.id = sec.session_id and s.is_current
        join staff sf on sf.id = sec.class_teacher_id
          or sf.id in (select staff_id from teaching_assignment where section_id = sec.id and session_id = s.id)
       where sec.deleted_at is null
    )
    select u.id from app_user u
     where u.status = 'active' and exists (
       select 1 from notice_audience na
        where na.notice_id = ${noticeId}
          and (na.audience_type = 'everyone'
            or (na.audience_type = 'role' and exists (select 1 from user_role ur where ur.user_id = u.id and ur.role_id = na.role_id))
            or exists (select 1 from belongs b where b.user_id = u.id
                 and (b.section_id = na.section_id or b.class_level_id = na.class_level_id or b.student_id = na.student_id)))
     )
  `
  return rows.map((r) => r.id)
}

async function insertAudiences(
  tx: Tx,
  noticeId: string,
  audiences: z.infer<typeof audienceSchema>,
) {
  for (const audience of audiences) {
    let roleId: string | null = null
    if (audience.type === 'role') {
      if (!audience.roleKey) throw badRequest('A role audience needs a role.')
      const [role] = await tx<{ id: string }[]>`select id from role where key = ${audience.roleKey}`
      if (!role) throw badRequest(`No such role: ${audience.roleKey}`)
      roleId = role.id
    }

    // The CHECK constraint in migration 0008 enforces the type/target pairing;
    // this just produces a readable error before we get there.
    const target = {
      everyone: true,
      role: Boolean(roleId),
      class_level: Boolean(audience.classLevelId),
      section: Boolean(audience.sectionId),
      student: Boolean(audience.studentId),
    }[audience.type]
    if (!target) throw badRequest(`A ${audience.type.replace('_', ' ')} audience is missing its target.`)

    await tx`
      insert into notice_audience (tenant_id, notice_id, audience_type, role_id,
                                   class_level_id, section_id, student_id)
      values (app_current_tenant(), ${noticeId}, ${audience.type}, ${roleId},
              ${audience.classLevelId ?? null}, ${audience.sectionId ?? null},
              ${audience.studentId ?? null})
    `
  }
}
