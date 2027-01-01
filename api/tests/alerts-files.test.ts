import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { loadEnv } from '../src/env.js'
import { capturedPushes, clearCapturedPushes } from '../src/lib/fcm.js'
import { sendWaitingAlerts } from '../src/modules/alerts/alerts.js'
import { assignTeacher, createGuardian, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture
let admin: string, teacher: string, parent: string, stranger: string
let kid: { studentId: string; enrolmentId: string }
let other: { studentId: string; enrolmentId: string }

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const phone = (cookie: string, token: string, locale = 'en') => call('PUT', '/devices', cookie, { token, platform: 'android', locale })
const send = async () => {
  await sendWaitingAlerts(fixture.tenantId)
  return capturedPushes().map((p) => [p.token, p.title])
}
const mark = (status: string, date = schoolDay()) =>
  call('POST', '/attendance/register', teacher, { sectionId: fixture.sectionA, date, entries: [{ enrolmentId: kid.enrolmentId, status }] })
const graceOver = () => db()`update alert set send_after = now() where outcome is null`

beforeAll(async () => {
  fixture = await resetSchool()
  const t = fixture.tenantId
  await db()`update academic_session set start_date = ${schoolDay(-200)}, end_date = ${schoolDay(160)}`
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  const u = await createUser({ tenantId: t, email: 'teacher@test.school', role: 'teacher' })
  await assignTeacher({ fixture, staffId: await createStaff({ tenantId: t, userId: u, employeeNo: 'T1', name: 'Asha' }), sectionId: fixture.sectionA })
  kid = await createStudentWithEnrolment({ fixture, admissionNo: 'AL-1', firstName: 'Kiran', sectionId: fixture.sectionA })
  other = await createStudentWithEnrolment({ fixture, admissionNo: 'AL-2', firstName: 'Lila', sectionId: fixture.sectionB })
  await createGuardian({ tenantId: t, email: 'parent@test.school', studentIds: [kid.studentId] })
  await createGuardian({ tenantId: t, email: 'stranger@test.school', studentIds: [other.studentId] })
  app = await makeApp()
  ;[admin, teacher, parent, stranger] = (await Promise.all(
    ['admin', 'teacher', 'parent', 'stranger'].map((n) => login(app, `${n}@test.school`)),
  )) as [string, string, string, string]
})
afterAll(async () => {
  await app.close()
  await closeDb()
})
beforeEach(async () => {
  clearCapturedPushes()
  await db()`truncate alert, device`
  await phone(parent, 'parent-phone')
  await phone(stranger, 'stranger-phone')
})

describe('alerts', () => {
  it('tell only that child’s parents about an absence, after a short grace', async () => {
    await mark('absent')
    expect(await send()).toEqual([])
    await graceOver()
    expect(await send()).toEqual([['parent-phone', 'Kiran is marked absent today']])
    expect(capturedPushes()[0]!.data).toEqual({ kind: 'absent', studentId: kid.studentId })
    expect(await send()).toHaveLength(1)
  })

  it('correct themselves only if the first one went out', async () => {
    await mark('present')
    expect(await send()).toEqual([['parent-phone', 'Correction: Kiran is at school']])
    clearCapturedPushes()
    await mark('absent')
    await mark('present')
    await graceOver()
    expect(await send()).toEqual([])
  })

  it('stay quiet about other days and repeated saves', async () => {
    await mark('absent', schoolDay(-1))
    await mark('present')
    await graceOver()
    expect(await send()).toEqual([])
  })

  it('are in the language chosen on the phone', async () => {
    await phone(parent, 'parent-phone', 'bn')
    await mark('absent')
    await graceOver()
    expect(await send()).toEqual([['parent-phone', 'Kiran আজ অনুপস্থিত']])
    await mark('present')
  })

  it('announce homework and notices to the right class', async () => {
    await call('POST', '/homework', teacher, { sectionId: fixture.sectionA, subjectId: fixture.subjectId, title: 'Page 4', dueDate: schoolDay(1) })
    const id = (await call('POST', '/notices', admin, { title: 'Sports day', body: 'x', audiences: [{ type: 'section', sectionId: fixture.sectionB }] })).json().id
    expect(await send()).toEqual([['parent-phone', 'Homework for Kiran: Mathematics']])
    await call('POST', `/notices/${id}/publish`, admin)
    await call('POST', `/notices/${id}/publish`, admin)
    expect((await send()).slice(1)).toEqual([['stranger-phone', 'Notice from school']])
  })

  it('wait for a notice’s own time, and go if it is taken down first', async () => {
    const later = new Date(Date.now() + 3_600_000).toISOString()
    const id = (await call('POST', '/notices', admin, { title: 'Later', body: 'x', publishAt: later, audiences: [{ type: 'everyone' }] })).json().id
    await call('POST', `/notices/${id}/publish`, admin)
    expect(await send()).toEqual([])
    await call('DELETE', `/notices/${id}`, admin)
    await graceOver()
    expect(await send()).toEqual([])
  })

  it('stop at sign-out, and follow the phone to its next user', async () => {
    const second = await login(app, 'parent@test.school')
    await phone(second, 'second-phone')
    await call('POST', '/auth/logout', second)
    await phone(stranger, 'parent-phone')
    await mark('absent')
    await graceOver()
    expect(await send()).toEqual([])
    await mark('present')
  })

  it('forget a phone that removed the app, retry a failure, and give up in the end', async () => {
    await phone(parent, 'gone-phone')
    await mark('absent')
    await graceOver()
    await send()
    expect(await db()`select 1 from device where token = 'gone-phone'`).toHaveLength(0)
    await phone(parent, 'fail-phone')
    await mark('present')
    for (let i = 0; i < 6; i++) {
      await graceOver()
      await send()
    }
    const [row] = await db()<{ outcome: string; attempts: number }[]>`select outcome, attempts from alert where kind = 'attendance_corrected'`
    expect(row).toEqual({ outcome: 'failed', attempts: 5 })
  })

  it('are dropped once they are too old to help', async () => {
    await mark('absent')
    await db()`update alert set send_after = now() - interval '13 hours'`
    expect(await send()).toEqual([])
    expect((await db()<{ outcome: string }[]>`select outcome from alert`)[0]!.outcome).toBe('expired')
    await mark('present')
  })

  it('remind families of fees once a day', async () => {
    const [u] = await db()<{ id: string }[]>`select id from app_user limit 1`
    await db()`insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, due_date, gross_amount, created_by)
               values (${fixture.tenantId}, ${fixture.sessionId}, ${kid.enrolmentId}, 'R-1', current_date, 100, ${u!.id})`
    expect((await call('POST', '/fees/remind', teacher)).statusCode).toBe(403)
    expect((await call('POST', '/fees/remind', admin)).json()).toEqual({ students: 1, alerted: 1 })
    expect((await call('POST', '/fees/remind', admin)).json()).toEqual({ students: 1, alerted: 0 })
    expect(await send()).toEqual([['parent-phone', 'Fee reminder for Kiran']])
  })

  it('refuse a broken Firebase key without printing it', () => {
    const bad = '{"private_key":"SECRET"}'
    try {
      loadEnv({ DATABASE_URL: 'x', TENANT_SLUG: 'x', FIREBASE_SERVICE_ACCOUNT: bad })
      expect.unreachable()
    } catch (e) {
      expect(String(e)).toMatch(/FIREBASE_SERVICE_ACCOUNT/)
      expect(String(e)).not.toContain('SECRET')
    }
  })
})

describe('homework files', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([0, 0, 0, 2]), Buffer.from('IDAT'), Buffer.alloc(6, 1), Buffer.alloc(4), Buffer.from('IEND'), Buffer.alloc(4)])
  const upload = (id: string, cookie: string, body: Buffer, type = 'image/png', name = 'page.png') =>
    app.inject({ method: 'POST', url: `/homework/${id}/files?name=${encodeURIComponent(name)}`, headers: { cookie, 'content-type': type }, payload: body })
  let hw: string
  let fileId: string

  it('are added by the teacher, up to three', async () => {
    hw = (await call('POST', '/homework', teacher, { sectionId: fixture.sectionA, subjectId: fixture.subjectId, title: 'Draw', dueDate: schoolDay(1) })).json().id
    expect((await upload(hw, parent, png)).statusCode).toBe(403)
    const res = await upload(hw, teacher, png, 'image/png', 'পাতা ১.png')
    expect(res.statusCode).toBe(201)
    fileId = res.json().id
    await upload(hw, teacher, png)
    await upload(hw, teacher, Buffer.from('%PDF-1.7 x'), 'application/pdf', 'sheet.pdf')
    expect((await upload(hw, teacher, png)).statusCode).toBe(409)
  })

  it('must really be a photo or PDF, and not too big', async () => {
    const h = (await call('POST', '/homework', teacher, { sectionId: fixture.sectionA, subjectId: fixture.subjectId, title: 'X', dueDate: schoolDay(1) })).json().id
    expect((await upload(h, teacher, Buffer.from('<script>alert(1)</script>'))).statusCode).toBe(400)
    expect((await upload(h, teacher, Buffer.concat([png, Buffer.alloc(4 * 1024 * 1024)]))).statusCode).toBe(413)
  })

  it('open for that class’s families and nobody else', async () => {
    const [item] = (await call('GET', `/parent/children/${kid.studentId}/homework`, parent)).json().data.filter((h: { id: string }) => h.id === hw)
    expect(item.files).toHaveLength(3)
    expect(item.files[0]).toMatchObject({ id: fileId, name: 'পাতা ১.png', type: 'image/png' })
    const res = await call('GET', `/files/${fileId}`, parent)
    expect(res.rawPayload.equals(png)).toBe(true)
    expect(res.headers['content-security-policy']).toContain('sandbox')
    expect((await call('GET', `/files/${fileId}`, stranger)).statusCode).toBe(404)
    expect((await call('POST', `/files/${fileId}/link`, stranger)).statusCode).toBe(404)
    expect((await app.inject({ method: 'GET', url: `/files/${fileId}` })).statusCode).toBe(401)
  })

  it('open in the phone’s viewer for five minutes', async () => {
    const { path } = (await call('POST', `/files/${fileId}/link`, parent)).json()
    expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(200)
    await db()`update document_link set expires_at = now() - interval '1 second'`
    expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(404)
  })

  it('go when removed, or when the homework is', async () => {
    expect((await call('DELETE', `/files/${fileId}`, parent)).statusCode).toBe(403)
    expect((await call('DELETE', `/files/${fileId}`, teacher)).statusCode).toBe(200)
    expect((await call('GET', `/files/${fileId}`, parent)).statusCode).toBe(404)
    const [left] = (await call('GET', `/parent/children/${kid.studentId}/homework`, parent)).json().data.filter((h: { id: string }) => h.id === hw)
    await call('DELETE', `/homework/${hw}`, teacher)
    expect((await call('GET', `/files/${left.files[0].id}`, parent)).statusCode).toBe(404)
  })
})
