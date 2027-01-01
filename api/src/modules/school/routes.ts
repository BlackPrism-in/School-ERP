import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { conflict, notFound, badRequest } from '../../lib/errors.js'

/**
 * School setup: the structural reference data every operational module hangs
 * off. Sessions, classes, sections and subjects.
 *
 * Reads are open to any signed-in user — these are non-personal lists that
 * populate filters everywhere. Writes require `settings.manage`.
 *
 * Deletes are refused whenever the row is in use. A school that deletes
 * "Class 10" mid-year and takes its enrolments with it has lost data it cannot
 * reconstruct, so the FKs are `on delete restrict` and this layer turns that
 * into an explanation rather than a 500.
 */
export async function schoolRoutes(app: FastifyInstance) {
  // ------------------------------------------------------------- sessions

  app.get('/school/sessions', async (request) => {
    request.requirePrincipal()
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select id, name, start_date as "startDate", end_date as "endDate",
               is_current as "isCurrent", status
          from academic_session
         order by start_date desc
      `
      return { data: rows }
    })
  })

  app.post('/school/sessions', async (request, reply) => {
    request.require('settings.manage')
    const body = z
      .object({
        name: z.string().trim().min(1).max(40),
        startDate: z.string().date(),
        endDate: z.string().date(),
        makeCurrent: z.boolean().default(false),
        /** Repeat this year's classes and sections, without teachers or students. */
        copySections: z.boolean().default(false),
      })
      .parse(request.body)

    if (body.endDate <= body.startDate) {
      throw badRequest('The session must end after it starts.')
    }

    return request.tx(async (tx) => {
      const [clash] = await tx`select 1 from academic_session where name = ${body.name}`
      if (clash) throw conflict(`A school year called “${body.name}” already exists.`)
      const [from] = await tx<{ id: string }[]>`select id from academic_session where is_current`

      // Only one session may be current; the partial unique index in
      // migration 0003 would otherwise reject this outright.
      if (body.makeCurrent) await closeCurrentSession(tx)
      const rows = await tx<{ id: string }[]>`
        insert into academic_session (tenant_id, name, start_date, end_date, is_current, status)
        values (app_current_tenant(), ${body.name}, ${body.startDate}, ${body.endDate},
                ${body.makeCurrent}, ${body.makeCurrent ? 'active' : 'planned'})
        returning id
      `
      if (body.copySections && from) {
        await tx`
          insert into section (tenant_id, branch_id, class_level_id, session_id, name, capacity)
          select tenant_id, branch_id, class_level_id, ${rows[0]!.id}, name, capacity
            from section where session_id = ${from.id} and deleted_at is null
        `
      }
      reply.code(201)
      return { id: rows[0]!.id }
    })
  })

  /** Switches the whole school to this year: registers, fees, classes and exams all follow it. */
  app.post('/school/sessions/:id/current', async (request) => {
    request.require('settings.manage')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    return request.tx(async (tx) => {
      const [session] = await tx<{ is_current: boolean }[]>`
        select is_current from academic_session where id = ${id}
      `
      if (!session) throw notFound('No such school year.')
      if (!session.is_current) {
        await closeCurrentSession(tx)
        await tx`update academic_session set is_current = true, status = 'active' where id = ${id}`
      }
      return { id, isCurrent: true }
    })
  })

  // -------------------------------------------------------- school details

  app.get('/school/profile', async (request) => {
    request.requirePrincipal()
    return request.tx((tx) => schoolProfile(tx))
  })

  app.patch('/school/profile', async (request) => {
    request.require('settings.manage')
    const body = z
      .object({
        phone: z
          .string()
          .trim()
          .max(20)
          .refine((v) => v === '' || (/^\+?[\d\s-]+$/.test(v) && v.replace(/\D/g, '').length >= 6), 'Enter a phone number.')
          .optional(),
        address: z.string().trim().max(200).optional(),
        board: z.string().trim().max(80).optional(),
        affiliationNo: z.string().trim().max(40).optional(),
        udiseCode: z.string().trim().refine((v) => v === '' || /^\d{11}$/.test(v), 'A UDISE code has 11 digits.').optional(),
      })
      .parse(request.body)
    return request.tx(async (tx) => {
      const rows = await tx`
        update branch
           set phone = ${body.phone === undefined ? tx`phone` : body.phone || null},
               address = ${body.address === undefined ? tx`address` : body.address || null},
               board = ${body.board === undefined ? tx`board` : body.board || null},
               affiliation_no = ${body.affiliationNo === undefined ? tx`affiliation_no` : body.affiliationNo || null},
               udise_code = ${body.udiseCode === undefined ? tx`udise_code` : body.udiseCode || null}
         where is_primary and deleted_at is null returning id
      `
      if (!rows.length) throw badRequest('This school has no main branch to save the number on.')
      return schoolProfile(tx)
    })
  })

  // --------------------------------------------------------- grade scale

  app.get('/school/grades', async (request) => {
    request.require('settings.manage')
    return request.tx((tx) => gradeScale(tx))
  })

  /**
   * Replaces the scale. Each grade runs from its own mark up to the next one,
   * so there are no gaps to fall into. Results already published keep the
   * grades they were published with.
   */
  app.put('/school/grades', async (request) => {
    request.require('settings.manage')
    const { grades } = z
      .object({
        grades: z
          .array(z.object({ grade: z.string().trim().min(1).max(10), from: z.number().min(0).max(100).multipleOf(0.01) }))
          .min(2)
          .max(15),
      })
      .parse(request.body)
    const sorted = [...grades].sort((a, b) => b.from - a.from)
    if (new Set(sorted.map((g) => g.from)).size !== sorted.length) throw badRequest('Two grades start at the same mark.')
    if (new Set(sorted.map((g) => g.grade)).size !== sorted.length) throw badRequest('Two grades have the same name.')
    if (sorted.at(-1)!.from !== 0) throw badRequest('The lowest grade must start at 0.')

    return request.tx(async (tx) => {
      const [scheme] = await tx<{ id: string }[]>`
        insert into grading_scheme (tenant_id, name, is_default) values (app_current_tenant(), 'Standard', true)
        on conflict (tenant_id) where is_default do update set is_default = true
        returning id
      `
      await tx`delete from grade_band where grading_scheme_id = ${scheme!.id}`
      await tx`
        insert into grade_band ${tx(
          sorted.map((g, i) => ({
            tenant_id: request.tenantId,
            grading_scheme_id: scheme!.id,
            grade: g.grade,
            min_percent: g.from,
            max_percent: i === 0 ? 100 : Math.round(sorted[i - 1]!.from * 100 - 1) / 100,
            is_failing: i === sorted.length - 1,
          })),
        )}
      `
      return gradeScale(tx)
    })
  })

  // -------------------------------------------------------------- classes

  app.get('/school/classes', async (request) => {
    request.requirePrincipal()
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select cl.id, cl.name, cl.code, cl.sort_order as "sortOrder",
               count(distinct sec.id) filter (where sec.deleted_at is null) as "sectionCount"
          from class_level cl
          left join section sec on sec.class_level_id = cl.id
               and sec.session_id = (select id from academic_session where is_current limit 1)
         where cl.deleted_at is null
         group by cl.id
         order by cl.sort_order, cl.name
      `
      return { data: rows.map((r) => ({ ...r, sectionCount: Number(r.sectionCount) })) }
    })
  })

  app.post('/school/classes', async (request, reply) => {
    request.require('settings.manage')
    const body = z
      .object({
        name: z.string().trim().min(1).max(60),
        code: z.string().trim().max(20).optional(),
        sortOrder: z.number().int().min(0).max(1000).default(0),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const existing = await tx`
        select 1 from class_level where name = ${body.name} and deleted_at is null
      `
      if (existing.length) throw conflict(`A class called “${body.name}” already exists.`)

      const rows = await tx<{ id: string }[]>`
        insert into class_level (tenant_id, name, code, sort_order)
        values (app_current_tenant(), ${body.name}, ${body.code ?? null}, ${body.sortOrder})
        returning id
      `
      reply.code(201)
      return { id: rows[0]!.id }
    })
  })

  app.delete('/school/classes/:id', async (request) => {
    request.require('settings.manage')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)

    return request.tx(async (tx) => {
      const [inUse] = await tx<{ count: string }[]>`
        select count(*) from enrolment where class_level_id = ${id}
      `
      if (Number(inUse!.count) > 0) {
        throw conflict(
          `That class has ${inUse!.count} enrolment(s) and cannot be removed. Its history must stay intact.`,
          'in_use',
        )
      }
      const rows = await tx<{ id: string }[]>`
        update class_level set deleted_at = now() where id = ${id} and deleted_at is null returning id
      `
      if (!rows.length) throw notFound('No such class.')
      return { id, deleted: true }
    })
  })

  // ------------------------------------------------------------- sections

  app.get('/school/sections', async (request) => {
    const principal = request.requirePrincipal()
    const query = z
      .object({ classId: z.string().uuid().optional(), sessionId: z.string().uuid().optional() })
      .parse(request.query)

    return request.tx(async (tx) => {
      // A teacher picking a class to mark should only see their own sections.
      const scopeClause =
        principal.scope.kind === 'sections'
          ? principal.scope.sectionIds.length
            ? tx`sec.id in ${tx(principal.scope.sectionIds)}`
            : tx`false`
          : tx`true`

      const rows = await tx<Record<string, unknown>[]>`
        select sec.id, sec.name, sec.capacity,
               cl.id as "classId", cl.name as "className",
               sec.session_id as "sessionId",
               st.id as "classTeacherId",
               nullif(concat_ws(' ', st.first_name, st.last_name), '') as "classTeacherName",
               count(distinct e.id) as "studentCount"
          from section sec
          join class_level cl on cl.id = sec.class_level_id
          left join staff st on st.id = sec.class_teacher_id
          left join enrolment e on e.section_id = sec.id and e.status = 'enrolled'
         where sec.deleted_at is null
           and sec.session_id = ${
             query.sessionId
               ? tx`${query.sessionId}::uuid`
               : tx`(select id from academic_session where is_current limit 1)`
           }
           and ${query.classId ? tx`sec.class_level_id = ${query.classId}` : tx`true`}
           and ${scopeClause}
         group by sec.id, cl.id, st.id
         order by cl.sort_order, cl.name, sec.name
      `
      return { data: rows.map((r) => ({ ...r, studentCount: Number(r.studentCount) })) }
    })
  })

  app.post('/school/sections', async (request, reply) => {
    request.require('settings.manage')
    const body = z
      .object({
        name: z.string().trim().min(1).max(30),
        classId: z.string().uuid(),
        sessionId: z.string().uuid().optional(),
        branchId: z.string().uuid().optional(),
        capacity: z.number().int().positive().max(500).optional(),
        classTeacherId: z.string().uuid().optional(),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const [session] = body.sessionId
        ? await tx<{ id: string }[]>`select id from academic_session where id = ${body.sessionId}`
        : await tx<{ id: string }[]>`select id from academic_session where is_current limit 1`
      if (!session) throw badRequest('No current academic session. Create one first.')

      const [branch] = body.branchId
        ? await tx<{ id: string }[]>`select id from branch where id = ${body.branchId} and deleted_at is null`
        : await tx<{ id: string }[]>`select id from branch where is_primary and deleted_at is null limit 1`
      if (!branch) throw badRequest('No branch to attach this section to.')

      const rows = await tx<{ id: string }[]>`
        insert into section (tenant_id, branch_id, class_level_id, session_id, name,
                             capacity, class_teacher_id)
        values (app_current_tenant(), ${branch.id}, ${body.classId}, ${session.id},
                ${body.name}, ${body.capacity ?? null}, ${body.classTeacherId ?? null})
        returning id
      `
      reply.code(201)
      return { id: rows[0]!.id }
    })
  })

  app.patch('/school/sections/:id', async (request) => {
    request.require('settings.manage')
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        capacity: z.number().int().positive().max(500).nullable().optional(),
        classTeacherId: z.string().uuid().nullable().optional(),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      if (body.classTeacherId) {
        const [teacher] = await tx<{ is_teaching: boolean }[]>`
          select is_teaching from staff where id = ${body.classTeacherId} and deleted_at is null
        `
        if (!teacher) throw notFound('No such staff member.')
        if (!teacher.is_teaching) throw badRequest('That staff member is not marked as teaching.')
      }
      const patch: Record<string, unknown> = {}
      if (body.capacity !== undefined) patch.capacity = body.capacity
      if (body.classTeacherId !== undefined) patch.class_teacher_id = body.classTeacherId
      if (!Object.keys(patch).length) return { id, updated: false }
      const rows = await tx`
        update section set ${tx(patch)} where id = ${id} and deleted_at is null returning id
      `
      if (!rows.length) throw notFound('No such section.')
      return { id, updated: true }
    })
  })

  // ------------------------------------------------------------- subjects

  app.get('/school/subjects', async (request) => {
    request.requirePrincipal()
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select id, name, code, kind from subject where deleted_at is null order by name
      `
      return { data: rows }
    })
  })

  app.post('/school/subjects', async (request, reply) => {
    request.require('settings.manage')
    const body = z
      .object({
        name: z.string().trim().min(1).max(80),
        code: z.string().trim().max(20).optional(),
        kind: z.enum(['theory', 'practical', 'both', 'non_academic']).default('theory'),
      })
      .parse(request.body)

    return request.tx(async (tx) => {
      const existing = await tx`select 1 from subject where name = ${body.name} and deleted_at is null`
      if (existing.length) throw conflict(`A subject called “${body.name}” already exists.`)

      const rows = await tx<{ id: string }[]>`
        insert into subject (tenant_id, name, code, kind)
        values (app_current_tenant(), ${body.name}, ${body.code ?? null}, ${body.kind})
        returning id
      `
      reply.code(201)
      return { id: rows[0]!.id }
    })
  })

  // -------------------------------------------------------------- periods

  app.get('/school/periods', async (request) => {
    request.requirePrincipal()
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select id, name, start_time as "startTime", end_time as "endTime",
               sort_order as "sortOrder"
          from period order by sort_order, start_time
      `
      return { data: rows }
    })
  })
}

async function closeCurrentSession(tx: Tx) {
  await tx`update academic_session set is_current = false, status = 'closed' where is_current`
}

/** The school's name and the number families ring, which is the main branch's. */
export type SchoolProfile = { name: string; phone: string | null; address: string | null; board: string | null; affiliationNo: string | null; udiseCode: string | null }

export async function schoolProfile(tx: Tx): Promise<SchoolProfile> {
  const [row] = await tx<SchoolProfile[]>`
    select t.name, b.phone, b.address, b.board, b.affiliation_no as "affiliationNo", b.udise_code as "udiseCode"
      from tenant t
      left join branch b on b.tenant_id = t.id and b.is_primary and b.deleted_at is null
     where t.id = app_current_tenant()
  `
  return row!
}

async function gradeScale(tx: Tx): Promise<{ data: { grade: string; from: number }[] }> {
  const rows = await tx<{ grade: string; from: string }[]>`
    select gb.grade, gb.min_percent as "from"
      from grade_band gb join grading_scheme gs on gs.id = gb.grading_scheme_id and gs.is_default
     order by gb.min_percent desc
  `
  return { data: rows.map((r) => ({ grade: r.grade, from: Number(r.from) })) }
}
