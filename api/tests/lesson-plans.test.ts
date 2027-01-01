import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { assignTeacher, createStaff, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let admin: string
let maths: string
let partner: string
let science: string
let bursar: string
let scienceId: string
let mathsUser: string
let adminUser: string

const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })

const plus = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
let week: string
let next: string

const write = (cookie: string, over: object = {}) =>
  call('POST', '/lesson-plans', cookie, { week, subjectId: fixture.subjectId, sectionIds: [fixture.sectionA], topic: 'Fractions', how: 'Pages 40 to 44', ...over })
const mine = async (cookie: string, w = week) => (await call('GET', `/lesson-plans/mine?week=${w}`, cookie)).json()
const office = async (w = week) => (await call('GET', `/lesson-plans?week=${w}`, admin)).json()

beforeAll(async () => {
  vi.stubEnv('PUSH_DRIVER', 'capture')
  fixture = await resetSchool()
  const t = fixture.tenantId
  adminUser = await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: t, email: 'bursar@test.school', role: 'accountant' })
  const [sub] = await db()<{ id: string }[]>`insert into subject (tenant_id, name) values (${t}, 'Science') returning id`
  scienceId = sub!.id

  mathsUser = await createUser({ tenantId: t, email: 'maths@test.school', role: 'teacher' })
  const mathsStaff = await createStaff({ tenantId: t, userId: mathsUser, employeeNo: 'E1', name: 'Maths' })
  await assignTeacher({ fixture, staffId: mathsStaff, sectionId: fixture.sectionA })
  await assignTeacher({ fixture, staffId: mathsStaff, sectionId: fixture.sectionB })
  const p = await createUser({ tenantId: t, email: 'partner@test.school', role: 'teacher' })
  await assignTeacher({ fixture, staffId: await createStaff({ tenantId: t, userId: p, employeeNo: 'E2', name: 'Partner' }), sectionId: fixture.sectionA })
  const s = await createUser({ tenantId: t, email: 'science@test.school', role: 'teacher' })
  const sStaff = await createStaff({ tenantId: t, userId: s, employeeNo: 'E3', name: 'Science' })
  await db()`insert into teaching_assignment (tenant_id, session_id, staff_id, section_id, subject_id)
             values (${t}, ${fixture.sessionId}, ${sStaff}, ${fixture.sectionA}, ${scienceId})`

  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  maths = await login(app, 'maths@test.school')
  partner = await login(app, 'partner@test.school')
  science = await login(app, 'science@test.school')
  bursar = await login(app, 'bursar@test.school')
  week = (await call('GET', '/lesson-plans/mine', maths)).json().thisWeek
  next = plus(week, 7)
  // The plans below reach a few weeks ahead, whatever day the tests run.
  await db()`update academic_session set start_date = ${plus(week, -60)}, end_date = ${plus(week, 30)} where id = ${fixture.sessionId}`
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await app.close()
  await closeDb()
})

describe('writing a plan', () => {
  it('lists what this teacher teaches, each waiting for a plan', async () => {
    const res = await mine(maths)
    expect(new Date(week).getUTCDay()).toBe(1)
    expect(res).toMatchObject({ week, thisWeek: week, canWrite: true })
    expect(res.data).toHaveLength(2)
    expect(res.data[0]).toMatchObject({ sectionId: fixture.sectionA, subjectName: 'Mathematics', periods: 0, plan: null, before: null })
    // Any day of a week means that week.
    expect((await mine(maths, plus(week, 3))).week).toBe(week)
  })

  it('writes the same plan for two classes at once, as drafts the office does not see', async () => {
    const res = await write(maths, { sectionIds: [fixture.sectionA, fixture.sectionB] })
    expect(res.statusCode).toBe(201)
    expect(res.json().ids).toHaveLength(2)
    expect((await mine(maths)).data.map((r: { plan: { topic: string; status: string } }) => [r.plan.topic, r.plan.status])).toEqual([['Fractions', 'draft'], ['Fractions', 'draft']])
    const seen = await office()
    expect(seen.waiting).toEqual([])
    expect(seen.data).toHaveLength(3)
    expect(seen.data.every((r: { plan: unknown }) => r.plan === null)).toBe(true)
    expect(seen.data[0].teachers).toContain('Maths')
  })

  it('refuses a second plan, and keeps nothing when one class already has one', async () => {
    const res = await write(partner)
    expect(res.statusCode).toBe(409)
    expect(res.json().error.code).toBe('plan_exists')
    await write(partner, { week: next })
    expect((await write(maths, { week: next, sectionIds: [fixture.sectionA, fixture.sectionB] })).statusCode).toBe(409)
    expect((await mine(maths, next)).data.map((r: { plan: unknown }) => !!r.plan)).toEqual([true, false])
  })

  it('shows what was planned the time before', async () => {
    expect((await mine(maths, next)).data[1].before).toEqual({ weekStart: week, topic: 'Fractions' })
  })

  it('refuses a subject, class, week or role that is not theirs', async () => {
    expect((await write(maths, { subjectId: scienceId })).statusCode).toBe(403)
    expect((await write(science, { subjectId: scienceId, sectionIds: [fixture.sectionA, fixture.sectionB] })).statusCode).toBe(403)
    // The office reviews plans. It writes only for what it teaches itself.
    expect((await write(admin, { week: next })).statusCode).toBe(403)
    expect((await write(bursar)).statusCode).toBe(403)
    expect((await write(science, { subjectId: scienceId, week: plus(week, -7) })).statusCode).toBe(400)
    expect((await write(science, { subjectId: scienceId, week: plus(week, 42) })).json().error.message).toContain('outside this school year')
    expect((await write(science, { subjectId: scienceId, week: plus(week, 70) })).json().error.message).toContain('8 weeks')
    expect((await write(science, { subjectId: scienceId, topic: '  ' })).statusCode).toBe(400)
    const id = (await mine(maths)).data[0].plan.id
    for (const [method, path] of [['PATCH', ''], ['DELETE', ''], ['POST', '/take-back']] as const) {
      expect((await call(method, `/lesson-plans/${id}${path}`, science, { topic: 'Mine' })).statusCode).toBe(403)
    }
    for (const cookie of [maths, bursar]) expect((await call('GET', '/lesson-plans', cookie)).statusCode).toBe(403)
    expect((await call('GET', '/lesson-plans/mine', bursar)).statusCode).toBe(403)
  })
})

describe('reviewing a plan', () => {
  let id: string
  const review = (body: object, cookie = admin) => call('POST', `/lesson-plans/${id}/review`, cookie, { version: 1, ...body })
  const edit = (body: object, cookie = maths) => call('PATCH', `/lesson-plans/${id}`, cookie, { topic: 'Fractions', how: '', ...body })
  const alerts = (user: string) => db()<{ kind: string; params: Record<string, string> }[]>`select kind, params from alert where user_id = ${user} order by created_at`

  it('reaches the office once sent, and can no longer be changed', async () => {
    id = (await mine(maths)).data[0].plan.id
    expect((await review({ approve: true })).statusCode).toBe(404)
    expect((await edit({ send: true })).statusCode).toBe(200)
    expect((await office()).waiting).toEqual([expect.objectContaining({ id, status: 'sent', version: 1, writtenBy: expect.any(String), subjectName: 'Mathematics' })])
    // It waits for an answer whichever week is being looked at.
    expect((await office(next)).waiting).toHaveLength(1)
    expect((await call('GET', '/dashboard/summary', admin)).json().plansWaiting).toBe(1)
    expect((await call('GET', '/dashboard/summary', maths)).json().plansWaiting).toBe(0)
    expect((await edit({ topic: 'Other' })).json().error.code).toBe('plan_sent')
    expect((await call('DELETE', `/lesson-plans/${id}`, maths)).statusCode).toBe(409)
  })

  it('tells the office once a day, not once a class', async () => {
    await call('PATCH', `/lesson-plans/${(await mine(maths)).data[1].plan.id}`, maths, { topic: 'Fractions', send: true })
    const sent = await alerts(adminUser)
    expect(sent.map((a) => a.kind)).toEqual(['plans_sent'])
    expect(sent[0]!.params.week).toBe(week.split('-').reverse().join('/'))
  })

  it('is not approved unread: one taken back and changed needs reading again', async () => {
    expect((await call('POST', `/lesson-plans/${id}/take-back`, maths)).statusCode).toBe(200)
    expect((await review({ approve: true })).statusCode).toBe(404)
    await edit({ topic: 'Decimals', send: true })
    expect((await review({ approve: true })).json().error.code).toBe('plan_changed')
  })

  it('goes back with a reason the teacher reads, and the teacher is told', async () => {
    expect((await review({ approve: false, version: 2 })).json().error.code).toBe('reason_required')
    expect((await review({ approve: false, version: 2, note: 'Add a test on Friday' }, maths)).statusCode).toBe(403)
    expect((await review({ approve: false, version: 2, note: 'Add a test on Friday' })).statusCode).toBe(200)
    expect((await review({ approve: true, version: 2 })).json().error.code).toBe('plan_answered')
    expect((await mine(maths)).data[0].plan).toMatchObject({ status: 'returned', note: 'Add a test on Friday', topic: 'Decimals' })
    const told = await alerts(mathsUser)
    expect(told).toEqual([expect.objectContaining({ kind: 'plan_returned', params: expect.objectContaining({ subject: 'Mathematics' }) })])
    // Lock screens show this, so the reason stays in the app.
    expect(JSON.stringify(told)).not.toContain('Friday')
  })

  it('can be finished by a colleague who shares the subject, then approved for good', async () => {
    expect((await edit({ topic: 'Decimals, test on Friday', send: true }, partner)).statusCode).toBe(200)
    expect((await review({ approve: true, version: 3 })).statusCode).toBe(200)
    expect((await mine(maths)).data[0].plan).toMatchObject({ status: 'approved', note: null })
    expect((await edit({ topic: 'Later' })).json().error.code).toBe('plan_approved')
    expect((await call('POST', `/lesson-plans/${id}/take-back`, maths)).statusCode).toBe(409)
    // Unless the principal changes their mind.
    expect((await review({ approve: false, version: 3, note: 'School trip that week' })).statusCode).toBe(200)
    expect((await call('DELETE', `/lesson-plans/${id}`, maths)).statusCode).toBe(200)
    expect((await mine(maths)).data[0].plan).toBeNull()
  })

  it('needs nobody else when the principal teaches the class', async () => {
    const staffId = await createStaff({ tenantId: fixture.tenantId, userId: adminUser, employeeNo: 'E9', name: 'Head' })
    await assignTeacher({ fixture, staffId, sectionId: fixture.sectionA })
    const before = (await alerts(adminUser)).length
    expect((await write(admin, { send: true })).statusCode).toBe(201)
    expect((await mine(admin)).data[0].plan).toMatchObject({ status: 'approved' })
    expect((await alerts(adminUser)).length).toBe(before)
  })
})
