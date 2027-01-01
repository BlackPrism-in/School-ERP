import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { assignTeacher, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let admin: string
let maths: string
let science: string
let classTeacher: string
let parent: string
let stranger: string
let bursar: string
let mine: { studentId: string; enrolmentId: string }
let other: { studentId: string; enrolmentId: string }
let scienceId: string

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })

const plus = (days: number) => new Date(Date.now() + 5.5 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10)

async function guardian(email: string, studentId: string) {
  const user = await createUser({ tenantId: fixture.tenantId, email, role: 'guardian' })
  const [g] = await db()<{ id: string }[]>`
    insert into guardian (tenant_id, first_name, phone, user_id) values (${fixture.tenantId}, 'P', ${`+9198${String(Math.random()).slice(2, 10)}`}, ${user}) returning id`
  await db()`insert into student_guardian (student_id, guardian_id, tenant_id, relation) values (${studentId}, ${g!.id}, ${fixture.tenantId}, 'mother')`
}

beforeAll(async () => {
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  const [sub] = await db()<{ id: string }[]>`insert into subject (tenant_id, name) values (${fixture.tenantId}, 'Science') returning id`
  scienceId = sub!.id

  const m = await createUser({ tenantId: fixture.tenantId, email: 'maths@test.school', role: 'teacher' })
  await assignTeacher({ fixture, staffId: await createStaff({ tenantId: fixture.tenantId, userId: m, employeeNo: 'E1', name: 'Maths' }), sectionId: fixture.sectionA })
  const s = await createUser({ tenantId: fixture.tenantId, email: 'science@test.school', role: 'teacher' })
  const sStaff = await createStaff({ tenantId: fixture.tenantId, userId: s, employeeNo: 'E2', name: 'Science' })
  await db()`insert into teaching_assignment (tenant_id, session_id, staff_id, section_id, subject_id)
             values (${fixture.tenantId}, ${fixture.sessionId}, ${sStaff}, ${fixture.sectionA}, ${scienceId})`
  const c = await createUser({ tenantId: fixture.tenantId, email: 'ct@test.school', role: 'teacher' })
  const cStaff = await createStaff({ tenantId: fixture.tenantId, userId: c, employeeNo: 'E3', name: 'CT' })
  await db()`update section set class_teacher_id = ${cStaff} where id = ${fixture.sectionA}`

  mine = await createStudentWithEnrolment({ fixture, admissionNo: 'H-1', firstName: 'Asha', sectionId: fixture.sectionA })
  other = await createStudentWithEnrolment({ fixture, admissionNo: 'H-2', firstName: 'Bina', sectionId: fixture.sectionB })
  await guardian('parent@test.school', mine.studentId)
  await guardian('stranger@test.school', other.studentId)

  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  maths = await login(app, 'maths@test.school')
  science = await login(app, 'science@test.school')
  classTeacher = await login(app, 'ct@test.school')
  parent = await login(app, 'parent@test.school')
  stranger = await login(app, 'stranger@test.school')
  bursar = await login(app, 'bursar@test.school')
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('homework', () => {
  let id: string

  it('offers a teacher only the subjects they teach', async () => {
    const res = await call('GET', '/homework/options', maths)
    expect(res.json().data).toEqual([expect.objectContaining({ sectionId: fixture.sectionA, subjectId: fixture.subjectId, subjectName: 'Mathematics' })])
  })

  it('is set for one subject in one class', async () => {
    const res = await call('POST', '/homework', maths, { sectionId: fixture.sectionA, subjectId: fixture.subjectId, title: 'Exercise 4.2', body: 'Questions 1 to 5', dueDate: plus(1) })
    expect(res.statusCode).toBe(201)
    id = res.json().id
  })

  it('refuses a subject, class or role that is not theirs', async () => {
    const base = { title: 'x', dueDate: plus(1) }
    expect((await call('POST', '/homework', maths, { ...base, sectionId: fixture.sectionA, subjectId: scienceId })).statusCode).toBe(403)
    expect((await call('POST', '/homework', maths, { ...base, sectionId: fixture.sectionB, subjectId: fixture.subjectId })).statusCode).toBe(403)
    expect((await call('POST', '/homework', classTeacher, { ...base, sectionId: fixture.sectionA, subjectId: fixture.subjectId })).statusCode).toBe(403)
    for (const cookie of [parent, bursar]) {
      expect((await call('POST', '/homework', cookie, { ...base, sectionId: fixture.sectionA, subjectId: fixture.subjectId })).statusCode).toBe(403)
      expect((await call('GET', '/homework', cookie)).statusCode).toBe(403)
    }
  })

  it('needs a date that has not passed, and a class of this year', async () => {
    const r = await call('POST', '/homework', maths, { sectionId: fixture.sectionA, subjectId: fixture.subjectId, title: 'x', dueDate: plus(-1) })
    expect(r.statusCode).toBe(400)
    expect((await call('POST', '/homework', admin, { sectionId: '00000000-0000-0000-0000-000000000000', subjectId: fixture.subjectId, title: 'x', dueDate: plus(1) })).statusCode).toBe(404)
  })

  it('reaches the families of that class and nobody else', async () => {
    const res = await call('GET', `/parent/children/${mine.studentId}/homework`, parent)
    expect(res.json().data).toEqual([expect.objectContaining({ id, title: 'Exercise 4.2', body: 'Questions 1 to 5', subjectName: 'Mathematics', dueDate: plus(1), seen: false })])
    expect((await call('GET', `/parent/children/${other.studentId}/homework`, stranger)).json().data).toEqual([])
    expect((await call('GET', `/parent/children/${mine.studentId}/homework`, stranger)).statusCode).toBe(404)
    const today = (await call('GET', `/parent/children/${mine.studentId}/today`, parent)).json()
    expect(today.homework).toEqual([expect.objectContaining({ id, seen: false })])
  })

  it('counts a family once, however often they tap', async () => {
    const url = `/parent/children/${mine.studentId}/homework/${id}/seen`
    expect((await call('POST', url, parent)).statusCode).toBe(200)
    expect((await call('POST', url, parent)).statusCode).toBe(200)
    expect((await call('GET', `/parent/children/${mine.studentId}/homework`, parent)).json().data[0].seen).toBe(true)
    const list = (await call('GET', '/homework', maths)).json().data
    expect(list).toEqual([expect.objectContaining({ id, seenCount: 1, studentCount: 1, canEdit: true })])
  })

  it("cannot be marked seen for another family's child or another class", async () => {
    expect((await call('POST', `/parent/children/${mine.studentId}/homework/${id}/seen`, stranger)).statusCode).toBe(404)
    expect((await call('POST', `/parent/children/${other.studentId}/homework/${id}/seen`, stranger)).statusCode).toBe(404)
  })

  it('shows a class teacher everything, to read only', async () => {
    expect((await call('GET', '/homework', classTeacher)).json().data).toEqual([expect.objectContaining({ id, canEdit: false })])
    expect((await call('GET', '/homework', science)).json().data).toEqual([])
    expect((await call('PATCH', `/homework/${id}`, science, { title: 'Mine now' })).statusCode).toBe(403)
    expect((await call('DELETE', `/homework/${id}`, classTeacher)).statusCode).toBe(403)
  })

  it('can be corrected, and taken down', async () => {
    expect((await call('PATCH', `/homework/${id}`, maths, { title: 'Exercise 4.3' })).statusCode).toBe(200)
    const [row] = (await call('GET', `/parent/children/${mine.studentId}/homework`, parent)).json().data
    expect(row).toMatchObject({ title: 'Exercise 4.3', body: 'Questions 1 to 5' })
    expect((await call('DELETE', `/homework/${id}`, maths)).statusCode).toBe(200)
    expect((await call('GET', `/parent/children/${mine.studentId}/homework`, parent)).json().data).toEqual([])
    expect((await call('DELETE', `/homework/${id}`, maths)).statusCode).toBe(404)
  })
})

describe('results for parents', () => {
  let examId: string

  it('stay hidden until the school publishes them', async () => {
    examId = (await call('POST', '/exams', admin, { name: 'Term 2', classLevelId: fixture.classId })).json().id
    const paper = (await call('POST', `/exams/${examId}/subjects`, admin, { subjectId: fixture.subjectId, theoryMax: 80, practicalMax: 20, objectiveMax: 0, passMarks: 33 })).json().id
    expect((await call('GET', `/exams/${examId}`, parent)).statusCode).toBe(404)
    for (const status of ['scheduled', 'mark_entry']) await call('POST', `/exams/${examId}/status`, admin, { status })
    for (const [e, sec, theory] of [[mine.enrolmentId, fixture.sectionA, 61.5], [other.enrolmentId, fixture.sectionB, 20]] as const) {
      const r = await call('POST', `/exams/subjects/${paper}/marks`, admin, { sectionId: sec, entries: [{ enrolmentId: e, isAbsent: false, theoryMarks: theory, practicalMarks: 18 }] })
      expect(r.statusCode).toBe(200)
    }
    expect((await call('GET', `/parent/children/${mine.studentId}/results`, parent)).json().data).toEqual([])
    for (const status of ['moderation', 'published']) expect((await call('POST', `/exams/${examId}/status`, admin, { status })).statusCode).toBe(200)
  })

  it('then show my child only, subject by subject', async () => {
    const res = await call('GET', `/parent/children/${mine.studentId}/results`, parent)
    expect(res.json().data).toEqual([expect.objectContaining({
      examId, name: 'Term 2', obtained: 79.5, maxMarks: 100, percentage: 79.5,
      subjects: [{ name: 'Mathematics', obtained: 79.5, maxMarks: 100, passMarks: 33, absent: false }],
    })])
    expect((await call('GET', `/parent/children/${mine.studentId}/results`, stranger)).statusCode).toBe(404)
  })
})

describe('what a parent may not read', () => {
  it('refuses the school-wide fee lists', async () => {
    for (const url of ['/fees/outstanding', '/fees/daybook', '/fees/structures', '/fees/heads']) {
      const res = await call('GET', url, parent)
      expect([url, res.statusCode]).toEqual([url, 403])
      expect((await call('GET', url, bursar)).statusCode).toBe(200)
    }
  })

  it('still shows the office number to call', async () => {
    await call('PATCH', '/school/profile', admin, { phone: '0353 243 1234' })
    expect((await call('GET', '/parent/children', parent)).json().officePhone).toBe('0353 243 1234')
  })
})
