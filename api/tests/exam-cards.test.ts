import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import {
  assignTeacher, createGuardian, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay,
  type Fixture,
} from './helpers.js'

/** Report cards, admit cards, the grade scale and the school's address. */
let app: FastifyInstance
let fixture: Fixture
let admin: string
let teacher: string
let parent: string
let aarav: { studentId: string; enrolmentId: string }
let diya: { studentId: string; enrolmentId: string }
let other: { studentId: string; enrolmentId: string }
let examId: string
let maths: string
let english: string

const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, cookie = admin, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const status = (to: string) => call('POST', `/exams/${examId}/status`, admin, { status: to })
const cards = (kind: string, query = '', cookie = admin) => call('GET', `/exams/${examId}/cards?kind=${kind}${query}`, cookie)

beforeAll(async () => {
  fixture = await resetSchool()
  const sql = db()
  await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  const user = await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  const staffId = await createStaff({ tenantId: fixture.tenantId, userId: user, employeeNo: 'E1', name: 'Maya' })
  await assignTeacher({ fixture, staffId, sectionId: fixture.sectionA })
  aarav = await createStudentWithEnrolment({ fixture, admissionNo: 'X-1', firstName: 'Aarav', sectionId: fixture.sectionA })
  diya = await createStudentWithEnrolment({ fixture, admissionNo: 'X-2', firstName: 'Diya', sectionId: fixture.sectionA })
  other = await createStudentWithEnrolment({ fixture, admissionNo: 'X-3', firstName: 'Kabir', sectionId: fixture.sectionB })
  await createGuardian({ tenantId: fixture.tenantId, email: 'parent@test.school', studentIds: [aarav.studentId] })
  const [subject] = await sql<{ id: string }[]>`insert into subject (tenant_id, name) values (${fixture.tenantId}, 'English') returning id`
  english = subject!.id

  for (const [day, mark] of [[-3, 'present'], [-2, 'half_day'], [-1, 'leave'], [5, 'absent']] as const) {
    await sql`
      insert into attendance_record (tenant_id, session_id, enrolment_id, date, status, marked_by)
      values (${fixture.tenantId}, ${fixture.sessionId}, ${aarav.enrolmentId}, ${schoolDay(day)}, ${mark}, ${user})
    `
  }

  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  teacher = await login(app, 'teacher@test.school')
  parent = await login(app, 'parent@test.school')
  examId = (await call('POST', '/exams', admin, { name: 'Half yearly', classLevelId: fixture.classId })).json().id
})

afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('grade scale', () => {
  it('is replaced as a whole, without gaps between grades', async () => {
    const res = await call('PUT', '/school/grades', admin, { grades: [{ grade: 'B', from: 45.5 }, { grade: 'A', from: 80 }, { grade: 'C', from: 0 }] })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual([{ grade: 'A', from: 80 }, { grade: 'B', from: 45.5 }, { grade: 'C', from: 0 }])
    const again = await call('PUT', '/school/grades', admin, { grades: [{ grade: 'A', from: 80 }, { grade: 'B', from: 40 }, { grade: 'C', from: 0 }] })
    expect(again.json()).toEqual((await call('GET', '/school/grades')).json())
    expect(await db()`select 1 from grading_scheme where tenant_id = ${fixture.tenantId}`).toHaveLength(1)
  })

  it.each([
    [[{ grade: 'A', from: 80 }, { grade: 'B', from: 10 }], 'start at 0'],
    [[{ grade: 'A', from: 50 }, { grade: 'B', from: 50 }, { grade: 'C', from: 0 }], 'same mark'],
    [[{ grade: 'A', from: 50 }, { grade: 'A', from: 0 }], 'same name'],
  ])('refuses a scale that cannot work', async (grades, why) => {
    const res = await call('PUT', '/school/grades', admin, { grades })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.message).toContain(why)
  })

  it('is the office’s to change', async () => {
    expect((await call('PUT', '/school/grades', teacher, { grades: [{ grade: 'A', from: 50 }, { grade: 'B', from: 0 }] })).statusCode).toBe(403)
  })
})

describe('school address', () => {
  it('is saved without touching the phone number', async () => {
    await call('PATCH', '/school/profile', admin, { phone: '0353 123 4567' })
    const res = await call('PATCH', '/school/profile', admin, { address: 'Hill Cart Road, Siliguri' })
    expect(res.json()).toMatchObject({ phone: '0353 123 4567', address: 'Hill Cart Road, Siliguri' })
  })
})

describe('admit cards', () => {
  it('wait until the exam is scheduled', async () => {
    const paper = (subjectId: string, extra: object) =>
      call('POST', `/exams/${examId}/subjects`, admin, { subjectId, theoryMax: 80, practicalMax: 20, passMarks: 33, ...extra })
    maths = (await paper(fixture.subjectId, { examDate: '2027-03-12', startTime: '10:30', durationMin: 180 })).json().id
    await paper(english, { examDate: '2027-03-10', startTime: '10:30' })
    expect((await cards('admit')).statusCode).toBe(409)
    await status('scheduled')
  })

  it('list every student with the papers in date order', async () => {
    const body = (await cards('admit')).json()
    expect(body.school).toEqual({ name: expect.any(String), phone: '0353 123 4567', address: 'Hill Cart Road, Siliguri' })
    expect(body.papers.map((p: { name: string; date: string }) => [p.name, p.date])).toEqual([['English', '2027-03-10'], [expect.any(String), '2027-03-12']])
    expect(body.papers[1]).toMatchObject({ startTime: '10:30', durationMin: 180 })
    expect(body.students.map((s: { name: string }) => s.name)).toHaveLength(3)
    expect(body.students[0]).not.toHaveProperty('result')
    expect((await cards('admit', `&sectionId=${fixture.sectionB}`)).json().students.map((s: { name: string }) => s.name)).toEqual([expect.stringContaining('Kabir')])
  })

  it('give a teacher only their own section, and a family none', async () => {
    expect((await cards('admit', '', teacher)).json().students).toHaveLength(2)
    expect((await cards('admit', `&sectionId=${fixture.sectionB}`, teacher)).statusCode).toBe(403)
    expect((await cards('admit', '', parent)).statusCode).toBe(403)
  })
})

describe('report cards', () => {
  it('wait until results are published', async () => {
    await status('mark_entry')
    expect((await cards('report')).statusCode).toBe(409)
    expect((await call('GET', `/parent/children/${aarav.studentId}/report-card/${examId}`, parent)).statusCode).toBe(409)
  })

  it('a paper cannot be changed to hold less than someone scored', async () => {
    const papers = (await call('GET', `/exams/${examId}`)).json().subjects as { id: string; subjectId: string }[]
    const enter = (paper: string, sectionId: string, entries: object[]) => call('POST', `/exams/subjects/${paper}/marks`, admin, { sectionId, entries })
    for (const p of papers) {
      const isMaths = p.id === maths
      await enter(p.id, fixture.sectionA, [
        { enrolmentId: aarav.enrolmentId, theoryMarks: isMaths ? 70 : 20, practicalMarks: isMaths ? 18 : 15 },
        isMaths ? { enrolmentId: diya.enrolmentId, isAbsent: true } : { enrolmentId: diya.enrolmentId, theoryMarks: 60, practicalMarks: 15 },
      ])
      await enter(p.id, fixture.sectionB, [{ enrolmentId: other.enrolmentId, isAbsent: true }])
    }
    const res = await call('POST', `/exams/${examId}/subjects`, admin, { subjectId: fixture.subjectId, theoryMax: 60, practicalMax: 20, passMarks: 33 })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('marks_above_maximum')
  })

  it('hold marks, grades, result and attendance up to that day', async () => {
    await status('moderation')
    expect((await status('published')).statusCode).toBe(200)
    const body = (await cards('report', `&sectionId=${fixture.sectionA}`)).json()
    expect(body.scale[0]).toEqual({ grade: 'A', from: 80 })
    const [first, second] = body.students
    expect(first).toMatchObject({
      admissionNo: 'X-1',
      result: { obtained: 123, maxMarks: 200, percentage: 61.5, grade: 'B', rank: 1, outcome: 'pass' },
      // One full day and one half; leave is not counted, nor is next week.
      attendance: { attended: 1.5, days: 2 },
    })
    expect(first.guardianName).toBeTruthy()
    expect(first.marks.find((m: { paperId: string }) => m.paperId === maths)).toMatchObject({ theory: 70, practical: 18, total: 88, grade: 'A', absent: false })
    expect(second.marks.find((m: { paperId: string }) => m.paperId === maths)).toMatchObject({ absent: true, grade: null })
    expect(second.attendance).toBeNull()
  })

  it('print nothing but “absent” for someone who sat no paper', async () => {
    const [kabir] = (await cards('report', `&enrolmentId=${other.enrolmentId}`)).json().students
    expect(kabir.result).toMatchObject({ outcome: 'absent', percentage: null, grade: null, rank: null })
  })

  it('keep their grades when the scale changes later', async () => {
    await call('PUT', '/school/grades', admin, { grades: [{ grade: 'Top', from: 20 }, { grade: 'Low', from: 0 }] })
    const [first] = (await cards('report', `&enrolmentId=${aarav.enrolmentId}`)).json().students
    expect(first.result.grade).toBe('B')
    expect(first.marks.map((m: { grade: string }) => m.grade).sort()).toEqual(['A', 'C'])
  })

  it('a parent gets their own child’s, without the rank, and nobody else’s', async () => {
    const mine = await call('GET', `/parent/children/${aarav.studentId}/report-card/${examId}`, parent)
    expect(mine.statusCode).toBe(200)
    expect(mine.json().students).toHaveLength(1)
    expect(mine.json().students[0].result).toMatchObject({ obtained: 123, rank: null })
    expect((await call('GET', `/parent/children/${diya.studentId}/report-card/${examId}`, parent)).statusCode).toBe(404)
    expect((await cards('report', '', parent)).statusCode).toBe(403)
  })
})
