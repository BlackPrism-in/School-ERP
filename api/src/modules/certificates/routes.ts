import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../db/client.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { schoolToday } from '../../lib/school-day.js'
import { nextNumber } from '../fees/receipts.js'
import { schoolProfile } from '../school/routes.js'

/**
 * Transfer and bonafide certificates, and ID cards.
 *
 * Only the office may write student records, so issuing one is the principal's
 * approval. What was printed is kept as it was. Unpaid fees are shown before a
 * transfer certificate is issued but never stop it: section 5 of the Right to
 * Education Act wants it given at once.
 */
const PAGE = 50

const idParam = z.object({ id: z.string().uuid() })
const line = (max: number) => z.string().trim().max(max).default('')
const needed = (max: number) => z.string().trim().min(1).max(max)

const family = { fatherName: line(160), motherName: line(160), guardianName: line(160) }

const transferInput = z.object({
  kind: z.literal('transfer'),
  ...family,
  nationality: line(60),
  category: line(60),
  penNo: line(30),
  admissionClass: line(60),
  subjects: line(400),
  lastResult: line(200),
  promotion: z.enum(['during', 'yes', 'no']),
  attendance: line(60),
  appliedOn: z.string().date(),
  leavingOn: z.string().date(),
  reason: needed(200),
  conduct: needed(80),
  remarks: line(300),
  /** Anything else this school's form asks for. */
  extra: z.array(z.object({ label: needed(60), value: needed(200) })).max(8).default([]),
})
const bonafideInput = z.object({ kind: z.literal('bonafide'), ...family, purpose: needed(160) })
const issueInput = z.discriminatedUnion('kind', [transferInput, bonafideInput])

const PARENT = { father: 'fatherName', mother: 'motherName', guardian: 'guardianName', other: 'guardianName' } as const

type Person = {
  id: string; name: string; admissionNo: string; dateOfBirth: string | null; admissionDate: string | null
  status: string; category: string | null; nationality: string | null; pen: string | null
  motherName: string | null; fatherName: string | null; guardianName: string | null
}

async function loadStudent(tx: Tx, id: string): Promise<Person> {
  const [student] = await tx<Person[]>`
    select id, concat_ws(' ', first_name, last_name) as name, admission_no as "admissionNo",
           to_char(date_of_birth, 'YYYY-MM-DD') as "dateOfBirth", to_char(admission_date, 'YYYY-MM-DD') as "admissionDate",
           status, category, nationality, pen, mother_name as "motherName", father_name as "fatherName", guardian_name as "guardianName"
      from student where id = ${id} and deleted_at is null
  `
  if (!student) throw notFound('No such student.')
  return student
}

type Place = { enrolmentId: string; sectionId: string; className: string; sectionName: string; sessionId: string; sessionName: string; isCurrent: boolean; status: string }

/** The class they sit in, or sat in last. Next year's place, given before the switch, doesn't count. */
async function lastPlace(tx: Tx, studentId: string): Promise<Place | null> {
  const [place] = await tx<Place[]>`
    select e.id as "enrolmentId", e.section_id as "sectionId", cl.name as "className", sec.name as "sectionName",
           s.id as "sessionId", s.name as "sessionName", s.is_current as "isCurrent", e.status
      from enrolment e
      join class_level cl on cl.id = e.class_level_id
      join section sec on sec.id = e.section_id
      join academic_session s on s.id = e.session_id
     where e.student_id = ${studentId}
     order by s.is_current desc, s.start_date desc limit 1
  `
  return place ?? null
}

/** Takes the child out of this year's class and any place already given for next year, or puts them back. */
async function moveEnrolments(tx: Tx, studentId: string, enrolmentId: string, from: 'enrolled' | 'transferred', to: 'enrolled' | 'transferred') {
  await tx`
    update enrolment e set status = ${to}
      from academic_session s
     where s.id = e.session_id and e.student_id = ${studentId} and e.status = ${from}
       and s.start_date >= (select s2.start_date from enrolment e2 join academic_session s2 on s2.id = e2.session_id where e2.id = ${enrolmentId})
  `
}

const summary = (tx: Tx) => tx`
  c.id, c.kind, c.certificate_no as "number", to_char(c.issued_on, 'YYYY-MM-DD') as "issuedOn",
  u.display_name as "issuedBy", c.student_id as "studentId", c.details->>'studentName' as "studentName",
  c.details->>'admissionNo' as "admissionNo", c.cancelled_at is not null as cancelled, c.cancel_reason as "cancelReason"`

export async function certificateRoutes(app: FastifyInstance) {
  /** The register: every certificate the school has issued, cancelled ones too. */
  app.get('/certificates', async (request) => {
    request.require('student.write')
    const q = z
      .object({ kind: z.enum(['transfer', 'bonafide']).optional(), q: z.string().trim().max(120).optional(), page: z.coerce.number().int().min(1).default(1) })
      .parse(request.query)
    const like = q.q ? `%${q.q.replace(/[\\%_]/g, '\\$&')}%` : null
    return request.tx(async (tx) => {
      const rows = await tx<Record<string, unknown>[]>`
        select ${summary(tx)}, count(*) over ()::int as total
          from certificate c join app_user u on u.id = c.issued_by
         where ${q.kind ? tx`c.kind = ${q.kind}` : tx`true`}
           and ${like ? tx`(c.certificate_no ilike ${like} or c.details->>'studentName' ilike ${like} or c.details->>'admissionNo' ilike ${like})` : tx`true`}
         order by c.created_at desc
         limit ${PAGE} offset ${(q.page - 1) * PAGE}
      `
      return { data: rows.map(({ total: _, ...r }) => r), page: q.page, pageSize: PAGE, total: Number(rows[0]?.total ?? 0) }
    })
  })

  app.get('/certificates/:id', async (request) => {
    request.require('student.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const [row] = await tx`
        select ${summary(tx)}, c.details from certificate c join app_user u on u.id = c.issued_by where c.id = ${id}
      `
      if (!row) throw notFound('No such certificate.')
      return row
    })
  })

  app.get('/students/:id/certificates', async (request) => {
    request.require('student.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => ({
      data: await tx`
        select ${summary(tx)} from certificate c join app_user u on u.id = c.issued_by
         where c.student_id = ${id} order by c.created_at desc
      `,
    }))
  })

  /** What the school already knows, to start the form with. */
  app.get('/students/:id/certificates/new', async (request) => {
    request.require('student.write')
    const { id } = idParam.parse(request.params)
    return request.tx(async (tx) => {
      const student = await loadStudent(tx, id)
      const place = await lastPlace(tx, id)
      const parents = await tx<{ relation: keyof typeof PARENT; name: string }[]>`
        select sg.relation, concat_ws(' ', g.first_name, g.last_name) as name
          from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
         where sg.student_id = ${id} order by sg.is_primary_contact desc, sg.created_at
      `
      // The admission register's spelling, when the school has given it.
      const names = { fatherName: student.fatherName ?? '', motherName: student.motherName ?? '', guardianName: student.guardianName ?? '' }
      for (const p of parents) names[PARENT[p.relation]] ||= p.name

      const [subjects, [exam], [days], [due]] = await Promise.all([
        tx<{ name: string }[]>`
          select distinct sub.name from teaching_assignment ta join subject sub on sub.id = ta.subject_id
           where ta.section_id = ${place?.sectionId ?? null} order by sub.name
        `,
        tx<{ name: string; outcome: string }[]>`
          select ex.name, r.outcome
            from exam_result r
            join exam ex on ex.id = r.exam_id and ex.status in ('published', 'locked')
            join enrolment e on e.id = r.enrolment_id
           where e.student_id = ${id} order by ex.published_at desc nulls last limit 1
        `,
        tx<{ attended: string; days: string }[]>`
          select coalesce(sum(case when status in ('present', 'late') then 1 when status = 'half_day' then 0.5 else 0 end), 0) as attended,
                 count(*) filter (where status not in ('leave', 'excused')) as days
            from attendance_record where enrolment_id = ${place?.enrolmentId ?? null} and period_id is null
        `,
        tx<{ total: string }[]>`
          select coalesce(sum(b.balance_amount), 0)::text as total
            from invoice_balance b join enrolment e on e.id = b.enrolment_id where e.student_id = ${id}
        `,
      ])
      return {
        today: await schoolToday(tx),
        student,
        place,
        ...names,
        subjects: subjects.map((s) => s.name),
        lastExam: exam ?? null,
        attendance: Number(days!.days) > 0 ? { attended: Number(days!.attended), days: Number(days!.days) } : null,
        due: due!.total,
        school: await schoolProfile(tx),
      }
    })
  })

  app.post('/students/:id/certificates', async (request, reply) => {
    const principal = request.require('student.write')
    const { id } = idParam.parse(request.params)
    const body = issueInput.parse(request.body)
    // It takes the child off the school's roll, as withdrawing does.
    if (body.kind === 'transfer') request.require('student.delete')

    return request.tx(async (tx) => {
      await tx`select 1 from student where id = ${id} for update`
      const student = await loadStudent(tx, id)
      const place = await lastPlace(tx, id)
      if (student.status !== 'active') {
        throw conflict(student.status === 'transferred' ? 'This student already has a transfer certificate.' : 'This student is no longer at the school.', 'not_at_school')
      }
      if (!place) throw badRequest('Give this student a class first.', 'no_class')
      if (!student.dateOfBirth) throw badRequest('Add the date of birth to the student’s record first. It is printed on the certificate.', 'no_date_of_birth')
      if (!body.fatherName && !body.motherName && !body.guardianName) throw badRequest('Write the name of a parent or guardian.', 'no_parent')

      const today = await schoolToday(tx)
      if (body.kind === 'bonafide' && !(place.isCurrent && place.status === 'enrolled')) {
        throw badRequest('This student has no class in the current school year.', 'no_class')
      }
      if (body.kind === 'transfer') {
        if (body.leavingOn > today || body.appliedOn > today) throw badRequest('Choose today or an earlier day.', 'future_date')
        if (student.admissionDate && body.leavingOn < student.admissionDate) throw badRequest('The last day is before the student was admitted.', 'before_admission')
      }

      const { kind, ...written } = body
      const details = {
        school: await schoolProfile(tx),
        studentName: student.name, admissionNo: student.admissionNo, dateOfBirth: student.dateOfBirth, admissionDate: student.admissionDate,
        className: place.className, sectionName: place.sectionName, sessionName: place.sessionName,
        ...written,
      }
      const [session] = await tx<{ id: string }[]>`select id from academic_session where is_current`
      const number = await nextNumber(tx, kind, session?.id ?? place.sessionId)
      const [row] = await tx<{ id: string }[]>`
        insert into certificate (tenant_id, student_id, enrolment_id, kind, certificate_no, issued_on, issued_by, details)
        values (app_current_tenant(), ${id}, ${place.enrolmentId}, ${kind}, ${number}, ${today}, ${principal.user.userId}, ${tx.json(details)})
        returning id
      `
      if (kind === 'transfer') {
        await tx`update student set status = 'transferred' where id = ${id}`
        await moveEnrolments(tx, id, place.enrolmentId, 'enrolled', 'transferred')
      }
      reply.code(201)
      return { id: row!.id, number }
    })
  })

  /** The number stays used. A cancelled transfer puts the child back in class. */
  app.post('/certificates/:id/cancel', async (request) => {
    const principal = request.require('student.write')
    const { id } = idParam.parse(request.params)
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(request.body)
    return request.tx(async (tx) => {
      const [row] = await tx<{ kind: string; student_id: string; enrolment_id: string }[]>`
        update certificate set cancelled_at = now(), cancelled_by = ${principal.user.userId}, cancel_reason = ${reason}
         where id = ${id} and cancelled_at is null returning kind, student_id, enrolment_id
      `
      if (!row) {
        const [there] = await tx`select 1 from certificate where id = ${id}`
        throw there ? conflict('This certificate is already cancelled.', 'already_cancelled') : notFound('No such certificate.')
      }
      if (row.kind === 'transfer') {
        request.require('student.delete')
        await tx`update student set status = 'active' where id = ${row.student_id} and status = 'transferred'`
        await moveEnrolments(tx, row.student_id, row.enrolment_id, 'transferred', 'enrolled')
      }
      return { id, cancelled: true }
    })
  })

  // ------------------------------------------------------------- ID cards

  app.get('/id-cards', async (request) => {
    request.require('student.write')
    const q = z.object({ sectionId: z.string().uuid().optional(), studentId: z.string().uuid().optional() })
      .refine((v) => v.sectionId || v.studentId, 'Choose a class or a student.')
      .parse(request.query)
    return request.tx(async (tx) => {
      const students = await tx`
        select st.id, concat_ws(' ', st.first_name, st.last_name) as name, st.admission_no as "admissionNo", e.roll_no as "rollNo",
               cl.name as "className", sec.name as "sectionName", s.name as "sessionName",
               to_char(st.date_of_birth, 'YYYY-MM-DD') as "dateOfBirth", st.blood_group as "bloodGroup",
               concat_ws(', ', nullif(st.address_line, ''), nullif(concat_ws(' ', nullif(st.city, ''), nullif(st.postal_code, '')), '')) as address,
               p.name as "parentName", p.phone as "parentPhone",
               (select d.id from document d where d.owner_type = 'student' and d.category = 'photo' and d.owner_id = st.id and d.deleted_at is null) as "photoId"
          from enrolment e
          join academic_session s on s.id = e.session_id and s.is_current
          join student st on st.id = e.student_id and st.deleted_at is null
          join section sec on sec.id = e.section_id
          join class_level cl on cl.id = e.class_level_id
          left join lateral (
            select concat_ws(' ', g.first_name, g.last_name) as name, g.phone
              from student_guardian sg join guardian g on g.id = sg.guardian_id and g.deleted_at is null
             where sg.student_id = st.id order by sg.is_primary_contact desc, sg.created_at limit 1
          ) p on true
         where e.status = 'enrolled'
           and ${q.studentId ? tx`st.id = ${q.studentId}` : tx`e.section_id = ${q.sectionId!}`}
         order by (case when e.roll_no ~ '^[0-9]+$' then lpad(e.roll_no, 12, '0') else e.roll_no end) nulls last, st.first_name
      `
      return { school: await schoolProfile(tx), data: students }
    })
  })
}
