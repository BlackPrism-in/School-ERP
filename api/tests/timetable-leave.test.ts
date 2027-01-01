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
    expect((await call('POST', `/leave/${leaveId}/decide`, admin, { approve: false, note: 'Too late' })).statusCode).toBe(409)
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

  it('lists the days nobody covers yet, to the office and on its dashboard', async () => {
    const tomorrow = schoolDay(1)
    const open = async () => (await call('GET', '/cover/open', admin)).json().data.filter((d: { date: string }) => d.date > today)
    const entry = (await call('PUT', '/timetable', admin, box({ weekday: weekday(tomorrow) }))).json().id
    const needed = { date: tomorrow, periods: 1, away: 'Asha' }
    expect((await call('GET', '/cover/open', asha)).statusCode).toBe(403)
    expect(await open()).toEqual([needed])
    expect((await call('GET', '/dashboard/summary', admin)).json().coverNeeded).toContainEqual(needed)
    expect((await call('GET', '/dashboard/summary', asha)).json().coverNeeded).toEqual([])

    await db()`insert into holiday (tenant_id, session_id, date, name) select ${fixture.tenantId}, id, ${tomorrow}, 'Puja' from academic_session where is_current`
    expect(await open()).toEqual([])
    await db()`delete from holiday where name = 'Puja'`

    await call('PUT', '/cover', admin, { entryId: entry, date: tomorrow, staffId: binaId })
    expect(await open()).toEqual([])
    await call('DELETE', `/timetable/${entry}`, admin)
  })

  it('sends the office to the first day that needs someone, and leaves today’s finished periods out', async () => {
    const week = schoolDay(7)
    const ask = async (from: string, to: string) => (await call('POST', '/leave', asha, { fromDate: from, toDate: to, reason: 'Course' })).json().id
    const decide = async (id: string, body: object) => call('POST', `/leave/${id}/decide`, admin, body)
    // Nothing is taught on the days before that weekday comes round again.
    const quiet = await ask(schoolDay(3), schoolDay(4))
    expect((await decide(quiet, { approve: true })).json().coverFrom).toBeNull()
    const busy = await ask(schoolDay(6), schoolDay(8))
    expect((await decide(busy, { approve: true })).json().coverFrom).toBe(week)

    await db()`update period set start_time = '00:00', end_time = '00:00:01' where id = ${p1}`
    const [now] = (await call('GET', '/cover/open', admin)).json().data.filter((d: { date: string }) => d.date === today)
    expect(now?.periods ?? 0).toBeLessThan(2)
    await db()`update period set start_time = '09:00', end_time = '09:40' where id = ${p1}`
  })

  it('needs a reason to turn leave down, and passes it on', async () => {
    const id = (await call('POST', '/leave', bina, { fromDate: schoolDay(10), toDate: schoolDay(10), reason: 'Trip' })).json().id
    const turnDown = (note?: string) => call('POST', `/leave/${id}/decide`, admin, { approve: false, note })
    expect((await turnDown()).json().error.code).toBe('reason_required')
    expect((await turnDown('  ')).statusCode).toBe(400)
    expect((await turnDown('Exams that day')).json()).toEqual({ id, status: 'rejected', coverFrom: null })
    expect((await call('GET', '/leave/mine', bina)).json().data[0]).toMatchObject({ status: 'rejected', decisionNote: 'Exams that day' })
  })

  it('can be cancelled before it starts, not after', async () => {
    expect((await call('POST', `/leave/${leaveId}/cancel`, asha)).statusCode).toBe(409)
    const later = (await call('POST', '/leave', bina, { fromDate: schoolDay(5), toDate: schoolDay(5), reason: 'Wedding' })).json().id
    expect((await call('POST', `/leave/${later}/cancel`, asha)).statusCode).toBe(404)
    await call('POST', `/leave/${later}/decide`, admin, { approve: true })
    expect((await call('POST', `/leave/${later}/cancel`, bina)).json().status).toBe('cancelled')
  })
})
