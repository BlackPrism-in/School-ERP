import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import {
  assignTeacher,
  createStaff,
  createStudentWithEnrolment,
  createUser,
  login,
  makeApp,
  resetSchool,
  type Fixture,
} from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let adminId: string

beforeAll(async () => {
  fixture = await resetSchool()
  adminId = await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })

  const teacherUser = await createUser({
    tenantId: fixture.tenantId,
    email: 'teacher@test.school',
    role: 'teacher',
  })
  const staffId = await createStaff({
    tenantId: fixture.tenantId,
    userId: teacherUser,
    employeeNo: 'EMP-1',
    name: 'Maya',
  })
  await assignTeacher({ fixture, staffId, sectionId: fixture.sectionA })

  // Two in the teacher's section, one outside it.
  await createStudentWithEnrolment({ fixture, admissionNo: 'A-1', firstName: 'One', sectionId: fixture.sectionA })
  await createStudentWithEnrolment({ fixture, admissionNo: 'A-2', firstName: 'Two', sectionId: fixture.sectionA })
  await createStudentWithEnrolment({ fixture, admissionNo: 'B-1', firstName: 'Three', sectionId: fixture.sectionB })

  app = await makeApp()
})

afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('dashboard summary', () => {
  it('reports the school and current session', async () => {
    const cookie = await login(app, 'admin@test.school')
    const res = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })

    expect(res.statusCode).toBe(200)
    expect(res.json().school.name).toBe('Test School')
    expect(res.json().session.name).toBe('2026-27')
  })

  it('gives an admin the school-wide count', async () => {
    const cookie = await login(app, 'admin@test.school')
    const res = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })
    expect(res.json().students.total).toBe(3)
  })

  /**
   * The figure on the landing screen must not imply access the caller does not
   * have — a teacher seeing "3 students" would be a scope leak in a number.
   */
  it('scopes a teacher to their own sections', async () => {
    const cookie = await login(app, 'teacher@test.school')
    const res = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })

    expect(res.json().students.total).toBe(2)
    expect(res.json().sections.total).toBe(1)
  })

  it('omits figures the caller has no permission for', async () => {
    const teacher = await login(app, 'teacher@test.school')
    const asTeacher = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie: teacher } })
    // Teachers have no staff.read.
    expect(asTeacher.json().staff).toBeNull()

    const bursar = await login(app, 'bursar@test.school')
    const asBursar = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie: bursar } })
    expect(asBursar.json().staff).toBeNull()
    expect(asBursar.json().students).not.toBeNull()
  })

  it('reports today in the school timezone with attendance and fee figures', async () => {
    const cookie = await login(app, 'admin@test.school')
    const body = (await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })).json()

    expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(body.attendance).toEqual({ sectionsTotal: 2, sectionsMarked: 0, present: 0, absent: 0, other: 0 })
    // Money stays a decimal string.
    expect(body.fees).toEqual({ collectedToday: '0.00', paymentsToday: 0, outstanding: '0.00', overdueStudents: 0 })
  })

  it('never shows a teacher school-wide money, and scopes their attendance', async () => {
    const cookie = await login(app, 'teacher@test.school')
    const body = (await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })).json()

    expect(body.fees).toBeNull()
    expect(body.attendance.sectionsTotal).toBe(1)
  })

  it('lists a teacher’s own classes with today’s register state, and nobody else’s', async () => {
    const summary = async (email: string) => {
      const cookie = await login(app, email)
      return (await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })).json()
    }
    const before = await summary('teacher@test.school')
    expect(before.classes).toHaveLength(1)
    expect(before.classes[0]).toMatchObject({ sectionId: fixture.sectionA, students: 2, marked: 0 })

    await db()`
      insert into attendance_record (tenant_id, session_id, enrolment_id, date, marked_by, status)
      select e.tenant_id, e.session_id, e.id, ${before.today}::date, ${adminId},
             case when st.admission_no = 'A-1' then 'present' else 'absent' end
        from enrolment e join student st on st.id = e.student_id where e.section_id = ${fixture.sectionA}
    `
    const after = await summary('teacher@test.school')
    expect(after.classes[0]).toMatchObject({ marked: 2, present: 1, absent: 1 })
    expect((await summary('admin@test.school')).classes).toHaveLength(2)
    // The bursar has no attendance.read.
    expect((await summary('bursar@test.school')).classes).toEqual([])
  })

  it('tells a teacher which marks are still to enter, until they are in', async () => {
    const [exam] = await db()<{ id: string }[]>`
      insert into exam (tenant_id, session_id, class_level_id, created_by, name, status)
      values (${fixture.tenantId}, ${fixture.sessionId}, ${fixture.classId}, ${adminId}, 'Term 1', 'mark_entry') returning id
    `
    const [paper] = await db()<{ id: string }[]>`
      insert into exam_subject (tenant_id, exam_id, subject_id, theory_max, pass_marks)
      values (${fixture.tenantId}, ${exam!.id}, ${fixture.subjectId}, 100, 33) returning id
    `
    const cookie = await login(app, 'teacher@test.school')
    const marks = async () =>
      (await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })).json().marksToEnter
    expect(await marks()).toMatchObject([{ examId: exam!.id, examName: 'Term 1', subjectName: 'Mathematics', left: 2 }])

    await db()`
      insert into mark (tenant_id, exam_subject_id, enrolment_id, entered_by, theory_marks)
      select e.tenant_id, ${paper!.id}, e.id, ${adminId}, 50 from enrolment e where e.section_id = ${fixture.sectionA}
    `
    expect(await marks()).toEqual([])

    const admin = await login(app, 'admin@test.school')
    const asAdmin = await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie: admin } })
    expect(asAdmin.json().marksToEnter).toEqual([])
  })

  it('says when today is a holiday', async () => {
    const cookie = await login(app, 'teacher@test.school')
    const get = async () => (await app.inject({ method: 'GET', url: '/dashboard/summary', headers: { cookie } })).json()
    const { today, holiday } = await get()
    expect(holiday).toBeNull()
    await db()`
      insert into holiday (tenant_id, session_id, date, name)
      values (${fixture.tenantId}, ${fixture.sessionId}, ${today}::date, 'Founders Day')
    `
    expect((await get()).holiday).toEqual({ name: 'Founders Day' })
  })

  it('requires authentication', async () => {
    const res = await app.inject({ method: 'GET', url: '/dashboard/summary' })
    expect(res.statusCode).toBe(401)
  })
})

describe('audit actor labels', () => {
  it('names the actor on trigger-written rows, not just explicit events', async () => {
    const cookie = await login(app, 'admin@test.school')
    await app.inject({
      method: 'POST',
      url: '/students',
      headers: { cookie },
      payload: { admissionNo: 'LABEL-1', firstName: 'Labelled' },
    })

    const [row] = await db()<{ actor_label: string | null }[]>`
      select actor_label from audit_log
       where entity_type = 'student' and action = 'insert'
         and after_data ->> 'admission_no' = 'LABEL-1'
    `
    // Without this the audit trail loses the name the moment a user is removed.
    expect(row!.actor_label).toBe('admin@test.school'.split('@')[0])
  })
})
