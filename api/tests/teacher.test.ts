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

/**
 * What a teacher may and may not do. Maya teaches Mathematics in section A;
 * Ravi is only the class teacher of section B.
 */
let app: FastifyInstance
let fixture: Fixture
let admin: string
let maya: string
let ravi: string
let pupilA: { studentId: string; enrolmentId: string }
let pupilB: { studentId: string; enrolmentId: string }
let scienceId: string

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
const call = (cookie: string, method: Method, url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })

beforeAll(async () => {
  fixture = await resetSchool()
  const { tenantId } = fixture
  await createUser({ tenantId, email: 'admin@test.school', role: 'admin' })

  const mayaUser = await createUser({ tenantId, email: 'maya@test.school', role: 'teacher' })
  const mayaStaff = await createStaff({ tenantId, userId: mayaUser, employeeNo: 'T1', name: 'Maya' })
  await assignTeacher({ fixture, staffId: mayaStaff, sectionId: fixture.sectionA })

  const raviUser = await createUser({ tenantId, email: 'ravi@test.school', role: 'teacher' })
  const raviStaff = await createStaff({ tenantId, userId: raviUser, employeeNo: 'T2', name: 'Ravi' })
  await db()`update section set class_teacher_id = ${raviStaff} where id = ${fixture.sectionB}`

  const userA = await createUser({ tenantId, email: 'pupil.a@test.school', role: 'student' })
  const userB = await createUser({ tenantId, email: 'pupil.b@test.school', role: 'student' })
  pupilA = await createStudentWithEnrolment({ fixture, admissionNo: 'P-A', firstName: 'Aarav', sectionId: fixture.sectionA, userId: userA })
  pupilB = await createStudentWithEnrolment({ fixture, admissionNo: 'P-B', firstName: 'Bhavya', sectionId: fixture.sectionB, userId: userB })

  const [science] = await db()<{ id: string }[]>`
    insert into subject (tenant_id, name) values (${tenantId}, 'Science') returning id
  `
  scienceId = science!.id

  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  maya = await login(app, 'maya@test.school')
  ravi = await login(app, 'ravi@test.school')
})

afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('notices from a teacher', () => {
  const note = (audiences: unknown[], title = 'Bring your atlas') => ({ title, body: 'Tomorrow, please.', audiences })
  const toA = () => [{ type: 'section', sectionId: fixture.sectionA }]

  async function send(cookie: string, audiences: unknown[], title?: string) {
    const res = await call(cookie, 'POST', '/notices', note(audiences, title))
    expect(res.statusCode).toBe(201)
    const id = res.json().id as string
    expect((await call(cookie, 'POST', `/notices/${id}/publish`)).statusCode).toBe(200)
    return id
  }

  it('reaches a class they teach, and only that class', async () => {
    const id = await send(maya, toA())
    const seen = async (email: string) =>
      (await call(await login(app, email), 'GET', '/notices')).json().data.some((n: { id: string }) => n.id === id)
    expect(await seen('pupil.a@test.school')).toBe(true)
    expect(await seen('pupil.b@test.school')).toBe(false)
  })

  it('works for a class teacher who teaches no subject there', async () => {
    await send(ravi, [{ type: 'section', sectionId: fixture.sectionB }], 'Class photo')
  })

  it('cannot go to the whole school, a role, a class level, a student or another class', async () => {
    for (const audience of [
      { type: 'everyone' },
      { type: 'role', roleKey: 'guardian' },
      { type: 'class_level', classLevelId: fixture.classId },
      { type: 'student', studentId: pupilB.studentId },
      { type: 'section', sectionId: fixture.sectionB },
    ]) {
      const res = await call(maya, 'POST', '/notices', note([...toA(), audience]))
      expect(res.statusCode, audience.type).toBe(403)
    }
  })

  it('cannot be widened by editing it afterwards', async () => {
    const id = await send(maya, toA())
    const res = await call(maya, 'PATCH', `/notices/${id}`, { audiences: [{ type: 'everyone' }] })
    expect(res.statusCode).toBe(403)
  })

  it('leaves other people’s notices alone', async () => {
    const id = await send(admin, [{ type: 'everyone' }], 'From the principal')
    expect((await call(maya, 'PATCH', `/notices/${id}`, { title: 'Changed' })).statusCode).toBe(403)
    expect((await call(maya, 'DELETE', `/notices/${id}`)).statusCode).toBe(403)

    const draft = (await call(admin, 'POST', '/notices', note([{ type: 'everyone' }], 'Not ready'))).json().id
    expect((await call(maya, 'POST', `/notices/${draft}/publish`)).statusCode).toBe(403)
    expect((await call(maya, 'GET', `/notices/${draft}`)).statusCode).toBe(403)
    const feed = (await call(maya, 'GET', '/notices')).json().data as { id: string; canEdit: boolean }[]
    expect(feed.some((n) => n.id === draft)).toBe(false)
    expect(feed.find((n) => n.id === id)!.canEdit).toBe(false)
  })

  it('stays editable by its author and by the office', async () => {
    const id = await send(maya, toA())
    expect((await call(maya, 'PATCH', `/notices/${id}`, { title: 'Bring a pencil too' })).statusCode).toBe(200)
    const feed = (await call(maya, 'GET', '/notices')).json().data as { id: string; canEdit: boolean }[]
    expect(feed.find((n) => n.id === id)!.canEdit).toBe(true)
    expect((await call(admin, 'DELETE', `/notices/${id}`)).statusCode).toBe(200)
  })

  it('marks a notice read when a teacher opens it', async () => {
    const id = await send(admin, [{ type: 'role', roleKey: 'teacher' }], 'Staff meeting')
    const read = async () =>
      (await call(maya, 'GET', '/notices')).json().data.find((n: { id: string }) => n.id === id).read
    expect(await read()).toBe(false)
    expect((await call(maya, 'GET', `/notices/${id}`)).statusCode).toBe(200)
    expect(await read()).toBe(true)
  })
})

describe('marks', () => {
  let examId: string
  let maths: string
  let science: string

  beforeAll(async () => {
    examId = (await call(admin, 'POST', '/exams', { name: 'Term 1', classLevelId: fixture.classId })).json().id
    const paper = async (subjectId: string) =>
      (await call(admin, 'POST', `/exams/${examId}/subjects`, { subjectId, theoryMax: 80, practicalMax: 20, passMarks: 33 })).json().id
    maths = await paper(fixture.subjectId)
    science = await paper(scienceId)
    for (const status of ['scheduled', 'mark_entry']) await call(admin, 'POST', `/exams/${examId}/status`, { status })
  })

  const enter = (cookie: string, paper: string, sectionId = fixture.sectionA, enrolmentId = pupilA.enrolmentId) =>
    call(cookie, 'POST', `/exams/subjects/${paper}/marks`, {
      sectionId,
      entries: [{ enrolmentId, theoryMarks: 60, practicalMarks: 15 }],
    })

  it('lists the open papers a teacher owns, and keeps them once finished', async () => {
    const papers = async (cookie: string) => (await call(cookie, 'GET', '/teacher/papers')).json().data
    expect(await papers(maya)).toMatchObject([
      { examSubjectId: maths, sectionId: fixture.sectionA, subjectName: 'Mathematics', total: 1, left: 1 },
    ])
    expect((await enter(maya, maths)).statusCode).toBe(200)
    expect(await papers(maya)).toMatchObject([{ examSubjectId: maths, total: 1, left: 0 }])
    expect(await papers(ravi)).toEqual([])
  })

  it('refuses a subject the teacher does not teach in that class', async () => {
    expect((await enter(maya, science)).statusCode).toBe(403)
    const sheet = await call(maya, 'GET', `/exams/subjects/${science}/marks?sectionId=${fixture.sectionA}`)
    expect(sheet.json().canEnter).toBe(false)
    const own = await call(maya, 'GET', `/exams/subjects/${maths}/marks?sectionId=${fixture.sectionA}`)
    expect(own.json().canEnter).toBe(true)
  })

  it('refuses a class teacher entering marks for a subject they do not teach', async () => {
    expect((await enter(ravi, maths, fixture.sectionB, pupilB.enrolmentId)).statusCode).toBe(403)
  })

  it('still lets the office enter any paper', async () => {
    expect((await enter(admin, science)).statusCode).toBe(200)
  })

  it('shows published results only to the people they concern', async () => {
    await enter(admin, maths, fixture.sectionB, pupilB.enrolmentId)
    await enter(admin, science, fixture.sectionB, pupilB.enrolmentId)
    await call(admin, 'POST', `/exams/${examId}/status`, { status: 'moderation' })
    expect((await call(admin, 'POST', `/exams/${examId}/status`, { status: 'published' })).statusCode).toBe(200)

    const names = async (cookie: string) =>
      (await call(cookie, 'GET', `/exams/${examId}/results`)).json().data.map((r: { name: string }) => r.name)
    expect(await names(await login(app, 'pupil.a@test.school'))).toEqual(['Aarav'])
    expect(await names(maya)).toEqual(['Aarav'])
    expect(await names(ravi)).toEqual(['Bhavya'])
    expect((await names(admin)).sort()).toEqual(['Aarav', 'Bhavya'])
  })
})

describe('sending a register from a phone', () => {
  let date: string
  const register = (cookie: string) =>
    call(cookie, 'GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${date}`).then((r) => r.json())
  const save = (cookie: string, status: string, baseVersion?: string | null) =>
    call(cookie, 'POST', '/attendance/register', {
      sectionId: fixture.sectionA,
      date,
      entries: [{ enrolmentId: pupilA.enrolmentId, status }],
      ...(baseVersion === undefined ? {} : { baseVersion }),
    })

  beforeAll(async () => {
    date = (await call(maya, 'GET', '/dashboard/summary')).json().today
  })

  it('has no version until it is marked, then changes with every edit', async () => {
    expect((await register(maya)).version).toBeNull()
    expect((await save(maya, 'present', null)).statusCode).toBe(200)
    const first = (await register(maya)).version
    expect(first).toEqual(expect.any(String))
    expect((await save(maya, 'late', first)).statusCode).toBe(200)
    expect((await register(maya)).version).not.toBe(first)
  })

  it('stops an old draft overwriting what someone saved since', async () => {
    const seen = (await register(maya)).version
    expect((await save(admin, 'absent')).statusCode).toBe(200)

    const res = await save(maya, 'present', seen)
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('register_changed')
    expect((await register(maya)).students[0].status).toBe('absent')
  })

  it('treats a repeat of a register that did arrive as sent, not as a clash', async () => {
    const seen = (await register(maya)).version
    expect((await save(maya, 'present', seen)).statusCode).toBe(200)
    // The phone lost the reply and tries again with the version it had.
    expect((await save(maya, 'present', seen)).statusCode).toBe(200)
  })

  it('does not lose either of two registers sent at the same moment', async () => {
    const seen = (await register(maya)).version
    const codes = (await Promise.all([save(maya, 'absent', seen), save(admin, 'leave', seen)])).map((r) => r.statusCode)
    expect(codes.sort()).toEqual([200, 409])
  })
})
