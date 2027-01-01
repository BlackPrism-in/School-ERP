import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let admin: string, asha: string, clerk: string
let ashaId: string, binaId: string, chandId: string
let entryId: string
const today = schoolDay()
const yesterday = schoolDay(-1)

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const mark = (entries: object[], date = today) => call('PUT', '/staff-attendance', admin, { date, entries })
type Row = { staffId: string; name: string; status: string | null; onLeave: boolean; needsReason: boolean; note: string | null; checkIn: string | null; markedBy: string | null }
const day = async (date = today): Promise<Row[]> => (await call('GET', `/staff-attendance?date=${date}`, admin)).json().data
const one = async (id: string, date = today) => (await day(date)).find((r) => r.staffId === id)!
const cover = async () => (await call('GET', `/cover?date=${today}`, admin)).json().data as { awayName: string; coverId: string | null; free: { id: string }[] }[]
const dashboard = async () => (await call('GET', '/dashboard/summary', admin)).json()
const clear = () => db()`truncate staff_attendance, leave_request, substitution cascade`
const leaveFor = async (from = today, to = today) => {
  const id = (await call('POST', '/leave', asha, { fromDate: from, toDate: to, reason: 'Fever' })).json().id
  expect((await call('POST', `/leave/${id}/decide`, admin, { approve: true })).statusCode).toBe(200)
}

beforeAll(async () => {
  fixture = await resetSchool()
  const t = fixture.tenantId
  await db()`update academic_session set start_date = ${schoolDay(-200)}, end_date = ${schoolDay(160)}`
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  ashaId = await createStaff({ tenantId: t, userId: await createUser({ tenantId: t, email: 'asha@test.school', role: 'teacher' }), employeeNo: 'T1', name: 'Asha' })
  binaId = await createStaff({ tenantId: t, userId: await createUser({ tenantId: t, email: 'bina@test.school', role: 'teacher' }), employeeNo: 'T2', name: 'Bina' })
  chandId = await createStaff({ tenantId: t, userId: await createUser({ tenantId: t, email: 'clerk@test.school', role: 'accountant' }), employeeNo: 'A1', name: 'Chand' })
  await createStudentWithEnrolment({ fixture, admissionNo: 'S1', firstName: 'Kiran', sectionId: fixture.sectionA })
  // One period that is never over, whatever the time these tests run at.
  const [p] = await db()<{ id: string }[]>`insert into period (tenant_id, name, start_time, end_time) values (${t}, 'All day', '00:00', '23:59:59.999') returning id`
  const [e] = await db()<{ id: string }[]>`
    insert into timetable_entry (tenant_id, session_id, section_id, weekday, period_id, subject_id, staff_id)
    values (${t}, ${fixture.sessionId}, ${fixture.sectionA}, extract(isodow from ${today}::date), ${p!.id}, ${fixture.subjectId}, ${ashaId}) returning id`
  entryId = e!.id
  app = await makeApp()
  ;[admin, asha, clerk] = (await Promise.all(['admin', 'asha', 'clerk'].map((n) => login(app, `${n}@test.school`)))) as [string, string, string]
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('marking the day', () => {
  it('belongs to the office', async () => {
    for (const who of [asha, clerk]) {
      expect((await call('GET', '/staff-attendance', who)).statusCode).toBe(403)
      expect((await call('GET', '/staff-attendance/month', who)).statusCode).toBe(403)
      expect((await call('PUT', '/staff-attendance', who, { date: today, entries: [{ staffId: ashaId, status: 'present' }] })).statusCode).toBe(403)
    }
  })

  it('starts with nobody marked, and keeps what is marked', async () => {
    expect((await day()).map((r) => [r.name, r.status])).toEqual([['Asha', null], ['Bina', null], ['Chand', null]])
    expect((await dashboard()).staffToday).toEqual({ total: 3, marked: 0, present: 0, away: [], holiday: false })
    const res = await mark([
      { staffId: ashaId, status: 'late', checkIn: '09:40', note: 'Bus broke down' },
      { staffId: binaId, status: 'present' },
      { staffId: chandId, status: 'absent' },
    ])
    expect(res.statusCode).toBe(200)
    expect(await one(ashaId)).toMatchObject({ status: 'late', checkIn: '09:40', note: 'Bus broke down', markedBy: 'admin', needsReason: false })
    expect((await dashboard()).staffToday).toEqual({ total: 3, marked: 3, present: 2, away: [{ name: 'Chand', leave: false }], holiday: false })
  })

  it('changes a mark and takes one back, and remembers both', async () => {
    await mark([{ staffId: ashaId, status: 'present' }, { staffId: chandId, status: null }])
    expect(await one(ashaId)).toMatchObject({ status: 'present', checkIn: null, note: null })
    expect((await one(chandId)).status).toBeNull()
    const log = await db()`select action from audit_log where entity_type = 'staff_attendance' order by id`
    expect(log.map((l) => String(l.action).toLowerCase())).toEqual(expect.arrayContaining(['insert', 'update', 'delete']))
  })

  it('leaves the time and marker alone when nothing changed', async () => {
    const at = async () => (await db()`select marked_at from staff_attendance where staff_id = ${ashaId}`)[0]!.marked_at.getTime()
    const before = await at()
    await mark([{ staffId: ashaId, status: 'present' }])
    expect(await at()).toBe(before)
  })

  it('refuses what cannot be true', async () => {
    expect((await mark([{ staffId: ashaId, status: 'present' }], schoolDay(1))).statusCode).toBe(400)
    expect((await call('GET', `/staff-attendance?date=${schoolDay(1)}`, admin)).statusCode).toBe(400)
    expect((await mark([{ staffId: ashaId, status: 'present' }], schoolDay(-300))).json().error.code).toBe('date_outside_session')
    expect((await mark([{ staffId: ashaId, status: 'absent', checkIn: '09:00' }])).statusCode).toBe(400)
    expect((await mark([{ staffId: ashaId, status: 'half_day', checkIn: '12:00', checkOut: '09:00' }])).statusCode).toBe(400)
    expect((await mark([{ staffId: ashaId, status: 'present' }, { staffId: ashaId, status: 'absent' }])).statusCode).toBe(400)
    expect((await mark([{ staffId: fixture.sectionA, status: 'present' }])).json().error.code).toBe('not_on_staff')
    expect((await one(ashaId)).status).toBe('present')
  })

  it('does not ask about someone who had not joined yet, or has left', async () => {
    await db()`update staff set join_date = ${today} where id = ${chandId}`
    expect((await day(yesterday)).map((r) => r.name)).toEqual(['Asha', 'Bina'])
    expect((await mark([{ staffId: chandId, status: 'present' }], yesterday)).json().error.code).toBe('not_on_staff')
    await db()`update staff set join_date = null, exit_date = ${yesterday} where id = ${chandId}`
    expect((await day()).map((r) => r.name)).toEqual(['Asha', 'Bina'])
    await db()`update staff set exit_date = null where id = ${chandId}`
  })

  it('needs a reason once the day is settled', async () => {
    const then = schoolDay(-5)
    await mark([{ staffId: binaId, status: 'absent' }], then)
    await db()`update staff_attendance set marked_at = now() - interval '3 days' where date = ${then}`
    expect((await one(binaId, then)).needsReason).toBe(true)
    expect((await mark([{ staffId: binaId, status: 'present' }], then)).json().error.code).toBe('reason_required')
    expect((await mark([{ staffId: binaId, status: null }], then)).json().error.code).toBe('reason_required')
    expect((await mark([{ staffId: binaId, status: 'present', note: 'Was on exam duty' }], then)).statusCode).toBe(200)
  })
})

describe('leave and cover', () => {
  it('knows approved leave before anyone is marked', async () => {
    await clear()
    await leaveFor()
    expect(await one(ashaId)).toMatchObject({ status: null, onLeave: true })
    expect((await dashboard()).staffToday).toMatchObject({ marked: 0, away: [{ name: 'Asha', leave: true }] })
  })

  it('asks for cover when a teacher is absent without leave', async () => {
    await clear()
    expect(await cover()).toEqual([])
    const res = await mark([{ staffId: ashaId, status: 'absent' }, { staffId: binaId, status: 'absent' }])
    expect(res.json()).toMatchObject({ coverPeriods: 1 })
    expect((await dashboard()).coverNeeded).toEqual([{ date: today, periods: 1, away: 'Asha' }])
    const [c] = await cover()
    expect(c).toMatchObject({ awayName: 'Asha', coverId: null })
    // Bina is absent too, so she is not offered.
    expect(c!.free.map((f) => f.id)).not.toContain(binaId)
    expect((await call('PUT', '/cover', admin, { entryId, date: today, staffId: binaId })).json().error.code).toBe('teacher_busy')
  })

  it('counts a period once when leave and the register agree', async () => {
    await clear()
    await leaveFor()
    expect((await mark([{ staffId: ashaId, status: 'leave' }])).json().coverPeriods).toBe(1)
    expect(await cover()).toHaveLength(1)
  })

  it('gives the class back when the teacher comes in after all', async () => {
    await clear()
    await leaveFor()
    expect((await call('PUT', '/cover', admin, { entryId, date: today, staffId: binaId })).statusCode).toBe(200)
    expect((await mark([{ staffId: ashaId, status: 'present' }])).json().coverPeriods).toBe(0)
    expect(await cover()).toEqual([])
    expect(await db()`select 1 from substitution`).toHaveLength(0)
  })

  it('needs someone else when the stand-in is absent', async () => {
    await clear()
    await mark([{ staffId: ashaId, status: 'absent' }])
    await call('PUT', '/cover', admin, { entryId, date: today, staffId: binaId })
    expect((await dashboard()).coverNeeded).toEqual([])
    expect((await mark([{ staffId: binaId, status: 'absent' }])).json().coverPeriods).toBe(1)
  })

  it('turns an absence into leave when the leave is approved afterwards', async () => {
    await clear()
    await mark([{ staffId: ashaId, status: 'absent' }, { staffId: binaId, status: 'absent' }], yesterday)
    await leaveFor(yesterday, yesterday)
    expect((await one(ashaId, yesterday)).status).toBe('leave')
    expect((await one(binaId, yesterday)).status).toBe('absent')
  })
})

describe('the month', () => {
  // The middle of last month, so every day is over and in one month.
  const last = new Date(`${today.slice(0, 7)}-01T00:00:00Z`)
  last.setUTCMonth(last.getUTCMonth() - 1)
  const month = last.toISOString().slice(0, 7)

  it('adds up days worked, half days as half, and who was missed', async () => {
    await clear()
    await mark([{ staffId: ashaId, status: 'present' }, { staffId: binaId, status: 'half_day' }, { staffId: chandId, status: 'present' }], `${month}-10`)
    await mark([{ staffId: ashaId, status: 'late' }, { staffId: binaId, status: 'leave' }], `${month}-11`)
    const sheet = (await call('GET', `/staff-attendance/month?month=${month}`, admin)).json()
    expect(sheet.daysMarked).toBe(2)
    expect(sheet.data).toEqual([
      expect.objectContaining({ name: 'Asha', present: 1, late: 1, worked: 2, missed: 0, days: { [`${month}-10`]: 'present', [`${month}-11`]: 'late' } }),
      expect.objectContaining({ name: 'Bina', halfDay: 1, leave: 1, worked: 0.5, missed: 0 }),
      expect.objectContaining({ name: 'Chand', present: 1, worked: 1, missed: 1 }),
    ])
    expect((await call('GET', '/staff-attendance/month?month=2027-13', admin)).statusCode).toBe(400)
  })

  it('shows each person their own, and nobody else’s', async () => {
    const mine = (await call('GET', `/staff-attendance/mine?month=${month}`, asha)).json()
    expect(mine).toMatchObject({ onStaff: true, present: 1, late: 1, worked: 2, data: [{ date: `${month}-11`, status: 'late' }, { date: `${month}-10`, status: 'present' }] })
    expect((await call('GET', '/staff-attendance/mine', admin)).json()).toMatchObject({ onStaff: false, data: [] })
  })

  it('keeps someone who has since left on the months they worked', async () => {
    await db()`update staff set deleted_at = now(), status = 'resigned' where id = ${chandId}`
    const names = async (m: string) => (await call('GET', `/staff-attendance/month?month=${m}`, admin)).json().data.map((r: { name: string }) => r.name)
    expect(await names(month)).toContain('Chand')
    expect(await names(today.slice(0, 7))).not.toContain('Chand')
    await db()`update staff set deleted_at = null, status = 'active' where id = ${chandId}`
  })
})

describe('holidays', () => {
  it('close the staff register only when they are for staff', async () => {
    await clear()
    const holiday = (date: string, appliesTo: string) => call('POST', '/attendance/holidays', admin, { date, name: 'Puja', appliesTo })
    expect((await holiday(today, 'students')).statusCode).toBe(201)
    expect((await mark([{ staffId: ashaId, status: 'present' }])).statusCode).toBe(200)
    // Already marked, so it cannot become their holiday.
    expect((await holiday(today, 'staff')).json().error.code).toBe('attendance_exists')
    expect((await holiday(yesterday, 'staff')).statusCode).toBe(201)
    expect((await mark([{ staffId: ashaId, status: 'present' }], yesterday)).json().error.code).toBe('is_holiday')
    expect((await call('GET', `/staff-attendance?date=${yesterday}`, admin)).json().holiday).toBe('Puja')
  })
})
