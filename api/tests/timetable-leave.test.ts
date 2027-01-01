import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createGuardian, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let admin: string, asha: string, bina: string, parent: string, stranger: string
let ashaId: string, binaId: string
let p1: string, p2: string
let kid: { studentId: string; enrolmentId: string }

const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const weekday = (day: string) => ((new Date(day).getUTCDay() + 6) % 7) + 1
const today = schoolDay()
const box = (over: object = {}) => ({ sectionId: fixture.sectionA, weekday: weekday(today), periodId: p1, subjectId: fixture.subjectId, staffId: ashaId, ...over })

beforeAll(async () => {
  fixture = await resetSchool()
  const t = fixture.tenantId
  await db()`update academic_session set start_date = ${schoolDay(-200)}, end_date = ${schoolDay(160)}`
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  ashaId = await createStaff({ tenantId: t, userId: await createUser({ tenantId: t, email: 'asha@test.school', role: 'teacher' }), employeeNo: 'T1', name: 'Asha' })
  binaId = await createStaff({ tenantId: t, userId: await createUser({ tenantId: t, email: 'bina@test.school', role: 'teacher' }), employeeNo: 'T2', name: 'Bina' })
  kid = await createStudentWithEnrolment({ fixture, admissionNo: 'TT-1', firstName: 'Kiran', sectionId: fixture.sectionA })
  const other = await createStudentWithEnrolment({ fixture, admissionNo: 'TT-2', firstName: 'Lila', sectionId: fixture.sectionB })
  await createGuardian({ tenantId: t, email: 'parent@test.school', studentIds: [kid.studentId] })
  await createGuardian({ tenantId: t, email: 'stranger@test.school', studentIds: [other.studentId] })
  app = await makeApp()
  ;[admin, asha, bina, parent, stranger] = (await Promise.all(
    ['admin', 'asha', 'bina', 'parent', 'stranger'].map((n) => login(app, `${n}@test.school`)),
  )) as [string, string, string, string, string]
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('periods', () => {
  it('are set by the office and cannot overlap', async () => {
    expect((await call('POST', '/school/periods', asha, { name: 'P1', startTime: '09:00', endTime: '09:40' })).statusCode).toBe(403)
    p1 = (await call('POST', '/school/periods', admin, { name: 'P1', startTime: '09:00', endTime: '09:40' })).json().id
    p2 = (await call('POST', '/school/periods', admin, { name: 'P2', startTime: '09:40', endTime: '10:20' })).json().id
    expect((await call('POST', '/school/periods', admin, { name: 'P3', startTime: '10:00', endTime: '10:40' })).statusCode).toBe(409)
    expect((await call('POST', '/school/periods', admin, { name: 'P3', startTime: '11:00', endTime: '10:40' })).statusCode).toBe(400)
    expect((await call('PATCH', `/school/periods/${p2}`, admin, { name: 'P2', startTime: '09:45', endTime: '10:25' })).statusCode).toBe(200)
  })
})

describe('timetable', () => {
  it('opens the class to the teacher it names', async () => {
    expect((await call('GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${today}`, asha)).statusCode).toBe(403)
    expect((await call('PUT', '/timetable', asha, box())).statusCode).toBe(403)
    expect((await call('PUT', '/timetable', admin, box())).statusCode).toBe(200)
    expect((await call('GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${today}`, asha)).statusCode).toBe(200)
  })

  it('never puts a teacher in two rooms', async () => {
    const res = await call('PUT', '/timetable', admin, box({ sectionId: fixture.sectionB }))
    expect(res.statusCode).toBe(409)
    expect(res.json().error.message).toContain('Grade 10-A')
    expect((await call('PUT', '/timetable', admin, box({ sectionId: fixture.sectionB, periodId: p2 }))).statusCode).toBe(200)
  })

  it('is seen by its teachers and its families only', async () => {
    const mine = (await call('GET', '/timetable/mine', asha)).json()
    expect(mine.entries.map((e: { sectionName: string }) => e.sectionName)).toEqual(['A', 'B'])
    expect((await call('GET', `/timetable?sectionId=${fixture.sectionA}`, bina)).statusCode).toBe(403)
    const res = (await call('GET', `/parent/children/${kid.studentId}/timetable`, parent)).json()
    expect(res.data).toEqual([expect.objectContaining({ periodName: 'P1', startTime: '09:00', subjectName: 'Mathematics', staffName: 'Asha' })])
    expect((await call('GET', `/parent/children/${kid.studentId}/timetable`, stranger)).statusCode).toBe(404)
  })

  it('keeps a period that is in use', async () => {
    expect((await call('DELETE', `/school/periods/${p1}`, admin)).statusCode).toBe(409)
  })
})

describe('leave and cover', () => {
  let leaveId: string

  it('is asked by staff, decided by the office', async () => {
    expect((await call('POST', '/leave', parent, { fromDate: today, toDate: today, reason: 'holiday' })).statusCode).toBe(403)
    expect((await call('POST', '/leave', asha, { fromDate: today, toDate: schoolDay(-1), reason: 'fever' })).statusCode).toBe(400)
    expect((await call('POST', '/leave', asha, { fromDate: schoolDay(-30), toDate: today, reason: 'fever' })).statusCode).toBe(400)
    const res = await call('POST', '/leave', asha, { fromDate: today, toDate: schoolDay(1), reason: 'Fever' })
    expect(res.statusCode).toBe(201)
    leaveId = res.json().id
    expect((await call('POST', '/leave', asha, { fromDate: schoolDay(1), toDate: schoolDay(2), reason: 'again' })).statusCode).toBe(409)
    expect((await call('GET', '/leave', asha)).statusCode).toBe(403)
    expect((await call('POST', `/leave/${leaveId}/decide`, asha, { approve: true })).statusCode).toBe(403)
    expect((await call('GET', `/cover?date=${today}`, admin)).json().data).toEqual([])
    expect((await call('GET', '/leave?status=pending', admin)).json().data).toEqual([expect.objectContaining({ id: leaveId, staffName: 'Asha', reason: 'Fever' })])
    expect((await call('POST', `/leave/${leaveId}/decide`, admin, { approve: true, note: 'Get well' })).json().status).toBe('approved')
    expect((await call('POST', `/leave/${leaveId}/decide`, admin, { approve: false })).statusCode).toBe(409)
    expect((await call('GET', '/leave/mine', asha)).json().data[0]).toMatchObject({ status: 'approved', decisionNote: 'Get well' })
    expect((await call('GET', '/leave/mine', bina)).json().data).toEqual([])
  })

  it('shows which periods need cover and who is free', async () => {
    const { data } = (await call('GET', `/cover?date=${today}`, admin)).json()
    expect(data).toHaveLength(2)
    expect(data[0]).toMatchObject({ periodName: 'P1', sectionName: 'A', awayName: 'Asha', coverId: null, free: [{ id: binaId, name: 'Bina' }] })
  })

  it('gives the substitute that class for that day, and only its register', async () => {
    const register = `/attendance/register?sectionId=${fixture.sectionA}&date=`
    expect((await call('GET', register + today, bina)).statusCode).toBe(403)
    const [first] = (await call('GET', `/cover?date=${today}`, admin)).json().data
    expect((await call('PUT', '/cover', admin, { entryId: first.entryId, date: schoolDay(1), staffId: binaId })).statusCode).toBe(400)
    expect((await call('PUT', '/cover', admin, { entryId: first.entryId, date: today, staffId: ashaId })).statusCode).toBe(409)
    expect((await call('PUT', '/cover', admin, { entryId: first.entryId, date: today, staffId: binaId })).statusCode).toBe(200)

    expect((await call('GET', register + today, bina)).statusCode).toBe(200)
    expect((await call('GET', register + schoolDay(-1), bina)).statusCode).toBe(403)
    const save = { sectionId: fixture.sectionA, entries: [{ enrolmentId: kid.enrolmentId, status: 'present' }] }
    expect((await call('POST', '/attendance/register', bina, { ...save, date: schoolDay(-1) })).statusCode).toBe(403)
    expect((await call('GET', `/students/${kid.studentId}`, bina)).statusCode).toBe(403)
    const notice = { title: 'x', body: 'y', audiences: [{ type: 'section', sectionId: fixture.sectionA }] }
    expect((await call('POST', '/notices', bina, notice)).statusCode).toBe(403)
    const classes = (await call('GET', '/dashboard/summary', bina)).json().classes
    expect(classes).toEqual([expect.objectContaining({ sectionId: fixture.sectionA, cover: true })])
    expect((await call('GET', '/timetable/mine', bina)).json().covers).toEqual([expect.objectContaining({ date: today, insteadOf: 'Asha' })])
  })

  it('takes cover away again when the office says so', async () => {
    const [first] = (await call('GET', `/cover?date=${today}`, admin)).json().data
    expect(first.coverName).toBe('Bina')
    await call('PUT', '/cover', admin, { entryId: first.entryId, date: today, staffId: null })
    expect((await call('GET', `/attendance/register?sectionId=${fixture.sectionA}&date=${today}`, bina)).statusCode).toBe(403)
  })

  it('can be cancelled before it starts, not after', async () => {
    expect((await call('POST', `/leave/${leaveId}/cancel`, asha)).statusCode).toBe(409)
    const later = (await call('POST', '/leave', bina, { fromDate: schoolDay(5), toDate: schoolDay(5), reason: 'Wedding' })).json().id
    expect((await call('POST', `/leave/${later}/cancel`, asha)).statusCode).toBe(404)
    await call('POST', `/leave/${later}/decide`, admin, { approve: true })
    expect((await call('POST', `/leave/${later}/cancel`, bina)).json().status).toBe('cancelled')
  })
})
