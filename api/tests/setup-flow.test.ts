import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

/** What a school does before day one, and again each April. */

let app: FastifyInstance
let fixture: Fixture
let admin: string
let owner: string
let bursar: string
let teacher: string
let staffId: string
let teacherUser: string
let student: { studentId: string; enrolmentId: string }

beforeAll(async () => {
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'owner@test.school', role: 'superadmin' })
  teacherUser = await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  staffId = await createStaff({ tenantId: fixture.tenantId, userId: teacherUser, employeeNo: 'E-1', name: 'Maya' })
  student = await createStudentWithEnrolment({ fixture, admissionNo: 'S-1', firstName: 'Asha', sectionId: fixture.sectionA })
  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  bursar = await login(app, 'bursar@test.school')
  owner = await login(app, 'owner@test.school')
  teacher = await login(app, 'teacher@test.school')
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })

describe('fee plans', () => {
  let planId: string

  it('lists plans with their true total, even once many students are billed', async () => {
    await createStudentWithEnrolment({ fixture, admissionNo: 'S-2', firstName: 'Bina', sectionId: fixture.sectionA })
    const tuition = (await call('POST', '/fees/heads', bursar, { name: 'Tuition' })).json().id
    const exam = (await call('POST', '/fees/heads', bursar, { name: 'Exam' })).json().id
    const made = await call('POST', '/fees/structures', bursar, {
      name: 'Class 10 yearly', classLevelId: fixture.classId, dueDate: '2027-01-31',
      items: [{ feeHeadId: tuition, amount: '5000' }, { feeHeadId: exam, amount: '500.50' }],
    })
    expect(made.statusCode).toBe(201)
    planId = made.json().id
    const billed = await call('POST', '/fees/assign', bursar, { sectionId: fixture.sectionA, feeStructureId: planId })
    expect(billed.json()).toEqual({ created: 2, skipped: 0 })

    const res = await call('GET', '/fees/structures', bursar)
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual([
      expect.objectContaining({ name: 'Class 10 yearly', totalAmount: '5500.50', assignedCount: 2, dueDate: '2027-01-31' }),
    ])
    expect(res.json().data[0].items).toEqual([
      { name: 'Tuition', amount: '5000.00' }, { name: 'Exam', amount: '500.50' },
    ])
  })

  it('bills only the students added since, when run again', async () => {
    await createStudentWithEnrolment({ fixture, admissionNo: 'S-3', firstName: 'Chitra', sectionId: fixture.sectionA })
    const again = await call('POST', '/fees/assign', bursar, { sectionId: fixture.sectionA, feeStructureId: planId })
    expect(again.json()).toEqual({ created: 1, skipped: 2 })
  })

  it("refuses to bill one class with another class's plan", async () => {
    const other = (await call('POST', '/school/classes', admin, { name: 'Grade 1', sortOrder: 1 })).json().id
    const sec = (await call('POST', '/school/sections', admin, { name: 'A', classId: other })).json().id
    const res = await call('POST', '/fees/assign', bursar, { sectionId: sec, feeStructureId: planId })
    expect(res.statusCode).toBe(400)
  })
})

describe('editing staff', () => {
  it('changes only what was sent', async () => {
    const id = (await call('POST', '/staff', admin, { employeeNo: 'E-9', firstName: 'Office', isTeaching: false })).json().id
    expect((await call('PATCH', `/staff/${id}`, admin, { designation: 'Clerk' })).statusCode).toBe(200)
    const after = (await call('GET', `/staff/${id}`, admin)).json()
    expect(after).toMatchObject({ designation: 'Clerk', isTeaching: false })
    await call('PATCH', `/staff/${id}`, admin, { designation: null })
    expect((await call('GET', `/staff/${id}`, admin)).json().designation).toBeNull()
  })

  it('moves the WhatsApp login with the mobile number and ends old sessions', async () => {
    expect((await call('PATCH', `/staff/${staffId}`, admin, { phone: '98300 11111' })).statusCode).toBe(200)
    const [user] = await db()`select phone from app_user where id = ${teacherUser}`
    expect(user!.phone).toBe('+919830011111')
    expect((await call('GET', '/auth/me', teacher)).statusCode).toBe(401)
    teacher = await login(app, 'teacher@test.school')
    // Saving the same number again must not sign anyone out.
    await call('PATCH', `/staff/${staffId}`, admin, { phone: '+919830011111', lastName: 'Thomas' })
    expect((await call('GET', '/auth/me', teacher)).statusCode).toBe(200)
  })

  it('refuses a number that is not a mobile, or is someone else’s login', async () => {
    expect((await call('PATCH', `/staff/${staffId}`, admin, { phone: '12345' })).statusCode).toBe(400)
    expect((await call('PATCH', `/staff/${staffId}`, admin, { phone: null })).statusCode).toBe(400)
    const u = await createUser({ tenantId: fixture.tenantId, email: 'x@test.school', role: 'teacher' })
    await db()`update app_user set phone = '+919830022222' where id = ${u}`
    expect((await call('PATCH', `/staff/${staffId}`, admin, { phone: '9830022222' })).statusCode).toBe(409)
  })

  it('does not let an administrator take over, or create, an owner login', async () => {
    const [o] = await db()<{ id: string }[]>`select id from app_user where email = 'owner@test.school'`
    const ownerStaff = await createStaff({ tenantId: fixture.tenantId, userId: o!.id, employeeNo: 'E-0', name: 'Owner' })
    expect((await call('PATCH', `/staff/${ownerStaff}`, admin, { phone: '9830033333' })).statusCode).toBe(403)
    expect((await call('PATCH', `/staff/${ownerStaff}`, owner, { phone: '9830033333' })).statusCode).toBe(200)
    const s = (await call('POST', '/staff', admin, { employeeNo: 'E-8', firstName: 'Sly' })).json().id
    expect((await call('POST', `/staff/${s}/account`, admin, { phone: '9830044444', role: 'superadmin' })).statusCode).toBe(403)
  })
})

describe('class teacher and school details', () => {
  it('a class teacher can be set, and then sees that class', async () => {
    expect((await call('GET', '/school/sections', teacher)).json().data).toHaveLength(0)
    expect((await call('PATCH', `/school/sections/${fixture.sectionB}`, admin, { classTeacherId: staffId })).statusCode).toBe(200)
    const mine = (await call('GET', '/school/sections', teacher)).json().data
    expect(mine).toEqual([expect.objectContaining({ id: fixture.sectionB, classTeacherId: staffId })])
    await call('PATCH', `/school/sections/${fixture.sectionB}`, admin, { classTeacherId: null })
    expect((await call('GET', '/school/sections', teacher)).json().data).toHaveLength(0)
    expect((await call('PATCH', `/school/sections/${fixture.sectionB}`, teacher, { capacity: 5 })).statusCode).toBe(403)
  })

  it('keeps the office phone number', async () => {
    expect((await call('PATCH', '/school/profile', admin, { phone: 'call me' })).statusCode).toBe(400)
    expect((await call('PATCH', '/school/profile', admin, { phone: '0353 243 1234' })).statusCode).toBe(200)
    expect((await call('GET', '/school/profile', teacher)).json()).toEqual({
      name: 'Test School', phone: '0353 243 1234', address: null, board: null, affiliationNo: null, udiseCode: null,
    })
    expect((await call('PATCH', '/school/profile', bursar, { phone: '' })).statusCode).toBe(403)
  })
})

describe('a new school year', () => {
  let next: string

  it('starts as planned, with the classes copied and nobody in them', async () => {
    const res = await call('POST', '/school/sessions', admin, {
      name: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31', copySections: true,
    })
    expect(res.statusCode).toBe(201)
    next = res.json().id
    const copied = (await call('GET', `/school/sections?sessionId=${next}`, admin)).json().data
    expect(copied.map((s: { className: string; name: string }) => `${s.className} ${s.name}`)).toEqual(['Grade 1 A', 'Grade 10 A', 'Grade 10 B'])
    expect(copied.every((s: { studentCount: number }) => s.studentCount === 0)).toBe(true)
    // Setup counts this year's sections only.
    const counts = (await call('GET', '/school/classes', admin)).json().data.map((c: { name: string; sectionCount: number }) => [c.name, c.sectionCount])
    expect(counts).toEqual([['Grade 1', 1], ['Grade 10', 2]])
    const now = (await call('GET', '/school/sessions', admin)).json().data.find((s: { isCurrent: boolean }) => s.isCurrent)
    expect(now.name).toBe('2026-27')
  })

  it('names a clash instead of failing', async () => {
    const res = await call('POST', '/school/sessions', admin, { name: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31' })
    expect(res.statusCode).toBe(409)
    expect(res.json().error.message).toContain('2027-28')
  })

  it('moves students forward, never back a year', async () => {
    const copied = (await call('GET', `/school/sections?sessionId=${next}`, admin)).json().data
    const to = copied.find((s: { className: string; name: string }) => s.className === 'Grade 10' && s.name === 'B').id
    const back = await call('POST', '/enrolment/promote', admin, { fromSectionId: to, toSectionId: fixture.sectionA })
    expect(back.statusCode).toBe(409)
    const res = await call('POST', '/enrolment/promote', admin, { fromSectionId: fixture.sectionA, toSectionId: to, retainStudentIds: [student.studentId] })
    expect(res.json()).toEqual({ promoted: 2, retained: 1 })
  })

  it('becomes the current year only when told to', async () => {
    expect((await call('POST', `/school/sessions/${next}/current`, bursar)).statusCode).toBe(403)
    expect((await call('POST', `/school/sessions/${next}/current`, admin)).statusCode).toBe(200)
    const all = (await call('GET', '/school/sessions', admin)).json().data
    expect(all.map((s: { name: string; isCurrent: boolean; status: string }) => [s.name, s.isCurrent, s.status])).toEqual([
      ['2027-28', true, 'active'], ['2026-27', false, 'closed'],
    ])
    expect((await call('POST', '/school/sessions/00000000-0000-0000-0000-000000000000/current', admin)).statusCode).toBe(404)
  })
})

describe('editing a notice', () => {
  it('keeps the priority when only the title changes', async () => {
    const id = (await call('POST', '/notices', admin, { title: 'Fire drill', body: 'Today', priority: 'urgent', audiences: [{ type: 'everyone' }] })).json().id
    await call('PATCH', `/notices/${id}`, admin, { title: 'Fire drill at 11' })
    expect((await call('GET', `/notices/${id}`, admin)).json()).toMatchObject({ title: 'Fire drill at 11', priority: 'urgent' })
  })
})
