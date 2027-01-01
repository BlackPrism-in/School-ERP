import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { FastifyInstance } from 'fastify'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { withContext } from '../src/db/context.js'
import { resetEnvCache } from '../src/env.js'
import { capturedPushes, clearCapturedPushes } from '../src/lib/fcm.js'
import { capturedWhatsApps, clearCapturedWhatsApps, sendWhatsAppAlert } from '../src/lib/whatsapp.js'
import { sendWaitingAlerts } from '../src/modules/alerts/alerts.js'
import { WHATSAPP_MESSAGES } from '../src/modules/alerts/whatsapp-messages.js'
import { assignTeacher, createGuardian, createStaff, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

/** Quiet hours, WhatsApp when the app can't be reached, and who got it. */
let app: FastifyInstance
let fixture: Fixture
let owner: string, admin: string, teacher: string, parent: string
let kid: { studentId: string; enrolmentId: string }
const SECRET = 'an-app-secret-for-tests'

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const send = () => sendWaitingAlerts(fixture.tenantId)
const due = () => db()`update alert set send_after = now() where outcome is null`
const mark = (status: string) =>
  call('POST', '/attendance/register', teacher, { sectionId: fixture.sectionA, date: schoolDay(), entries: [{ enrolmentId: kid.enrolmentId, status }] })
const only = async () => (await db()<Record<string, unknown>[]>`select outcome, whatsapp_id, whatsapp_status, problem, attempts from alert order by created_at desc limit 1`)[0]!
const setPhone = (phone: string) => db()`update guardian set phone = ${phone}, whatsapp_alerts = true where user_id = (select id from app_user where email = 'parent@test.school')`
const settings = (over: object = {}) => ({ quietFrom: null, quietTo: null, whatsappKinds: ['absent', 'attendance_corrected'], whatsappLanguage: 'en', whatsappOn: true, whatsappDailyLimit: 100, ...over })
const absent = async () => {
  await mark('present')
  await db()`truncate alert`
  await mark('absent')
  await due()
}

beforeAll(async () => {
  vi.stubEnv('WHATSAPP_APP_SECRET', SECRET)
  vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'a-phrase-for-tests')
  resetEnvCache()
  fixture = await resetSchool()
  const t = fixture.tenantId
  await createUser({ tenantId: t, email: 'owner@test.school', role: 'superadmin' })
  await createUser({ tenantId: t, email: 'admin@test.school', role: 'admin' })
  const u = await createUser({ tenantId: t, email: 'teacher@test.school', role: 'teacher' })
  await assignTeacher({ fixture, staffId: await createStaff({ tenantId: t, userId: u, employeeNo: 'T1', name: 'Asha' }), sectionId: fixture.sectionA })
  kid = await createStudentWithEnrolment({ fixture, admissionNo: 'WA-1', firstName: 'Kiran', sectionId: fixture.sectionA })
  await createGuardian({ tenantId: t, email: 'parent@test.school', studentIds: [kid.studentId] })
  app = await makeApp()
  ;[owner, admin, teacher, parent] = (await Promise.all(
    ['owner', 'admin', 'teacher', 'parent'].map((n) => login(app, `${n}@test.school`)),
  )) as [string, string, string, string]
})
afterAll(async () => {
  vi.unstubAllEnvs()
  resetEnvCache()
  await app.close()
  await closeDb()
})
beforeEach(async () => {
  clearCapturedPushes()
  clearCapturedWhatsApps()
  await db()`truncate alert, device`
  await setPhone('+919800000001')
  expect((await call('PUT', '/alerts/settings', owner, settings())).statusCode).toBe(200)
})

describe('WhatsApp', () => {
  it('goes to a parent whose phone has no app, and not to one who has it', async () => {
    await absent()
    await send()
    expect(capturedWhatsApps()).toEqual([{ to: '+919800000001', template: 'edunova_absent', language: 'en', values: ['Kiran', 'Test School'] }])
    expect(await only()).toMatchObject({ outcome: 'whatsapp', whatsapp_status: 'accepted', problem: null })

    clearCapturedWhatsApps()
    await call('PUT', '/devices', parent, { token: 'parent-phone', platform: 'android' })
    await absent()
    await send()
    expect(capturedPushes()).toHaveLength(1)
    expect(capturedWhatsApps()).toEqual([])
    expect(await only()).toMatchObject({ outcome: 'sent', whatsapp_status: null })
  })

  it('takes over at once when the app can’t be reached', async () => {
    await call('PUT', '/devices', parent, { token: 'fail-phone-1', platform: 'android' })
    await absent()
    await send()
    expect(await only()).toMatchObject({ outcome: 'whatsapp', attempts: 1 })
  })

  it('stays off until it is switched on, and for kinds the school did not choose', async () => {
    await call('PUT', '/alerts/settings', owner, settings({ whatsappOn: false }))
    await absent()
    await send()
    await call('PUT', '/alerts/settings', owner, settings({ whatsappKinds: ['results'] }))
    await absent()
    await send()
    expect(capturedWhatsApps()).toEqual([])
    expect((await only()).outcome).toBe('no_device')
  })

  it('stops at the daily limit, which counts the last 24 hours', async () => {
    await call('PUT', '/alerts/settings', owner, settings({ whatsappDailyLimit: 1 }))
    await absent()
    await send()
    await mark('present')
    await send()
    expect(capturedWhatsApps()).toHaveLength(1)
    expect(await only()).toMatchObject({ outcome: 'failed', problem: 'Today’s WhatsApp limit for the school was reached.' })
    expect((await call('GET', '/alerts/settings', admin)).json().whatsappUsed).toBe(1)
    await db()`update alert set finished_at = now() - interval '25 hours'`
    expect((await call('GET', '/alerts/settings', admin)).json().whatsappUsed).toBe(0)
  })

  it('keeps trying when WhatsApp is busy, and says why when a number is not on it', async () => {
    await setPhone('+919800000008')
    await absent()
    await send()
    expect(await only()).toMatchObject({ outcome: null, attempts: 1, problem: 'WhatsApp is limiting how many messages we can send.' })
    await setPhone('+919800000009')
    await due()
    await send()
    expect(await only()).toMatchObject({ outcome: 'failed', attempts: 2, problem: 'This number could not be reached on WhatsApp.' })
  })

  it('is never sent to staff, or to a parent the office switched off', async () => {
    const path = `/students/${kid.studentId}/guardians`
    const [g] = (await call('GET', path, admin)).json().data
    expect(g.whatsappAlerts).toBe(true)
    expect((await call('PUT', `${path}/${g.id}/whatsapp`, parent, { on: false })).statusCode).toBe(403)
    expect((await call('PUT', `${path}/${g.id}/whatsapp`, admin, { on: false })).json()).toEqual({ on: false })
    await absent()
    await send()
    await call('PUT', '/alerts/settings', owner, settings({ whatsappKinds: ['notice'] }))
    const id = (await call('POST', '/notices', admin, { title: 'Meeting', body: 'x', audiences: [{ type: 'role', roleKey: 'teacher' }] })).json().id
    await call('POST', `/notices/${id}/publish`, admin)
    await send()
    expect(capturedWhatsApps()).toEqual([])
  })

  it('works with phone alerts switched off for the whole server', async () => {
    vi.stubEnv('PUSH_DRIVER', 'off')
    resetEnvCache()
    try {
      await absent()
      await send()
      expect(capturedWhatsApps()).toHaveLength(1)
      await call('PUT', '/alerts/settings', owner, settings({ whatsappOn: false }))
      await absent()
      expect(await db()`select 1 from alert`).toHaveLength(0)
    } finally {
      vi.stubEnv('PUSH_DRIVER', 'capture')
      resetEnvCache()
    }
  })
})

describe('Meta’s reports', () => {
  const post = (value: object, secret = SECRET) => {
    const payload = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value }] }] })
    return app.inject({
      method: 'POST', url: '/webhooks/whatsapp', payload,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}` },
    })
  }
  const sent = async () => {
    await absent()
    await send()
    return (await only()).whatsapp_id as string
  }

  it('are accepted only with the right signature or phrase', async () => {
    const id = await sent()
    expect((await post({ statuses: [{ id, status: 'read' }] }, 'someone-else-entirely')).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url: '/webhooks/whatsapp', payload: {} })).statusCode).toBe(400)
    expect((await only()).whatsapp_status).toBe('accepted')
    const hello = (phrase: string) => app.inject({ method: 'GET', url: `/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=123&hub.verify_token=${phrase}` })
    expect((await hello('a-phrase-for-tests')).body).toBe('123')
    expect((await hello('wrong')).statusCode).toBe(403)
  })

  it('move a message forward only, however they arrive', async () => {
    const id = await sent()
    await post({ statuses: [{ id, status: 'sent' }, { id, status: 'delivered' }] })
    expect((await only()).whatsapp_status).toBe('delivered')
    await post({ statuses: [{ id, status: 'sent' }] })
    await post({ statuses: [{ id, status: 'failed', errors: [{ code: 131026 }] }] })
    expect(await only()).toMatchObject({ outcome: 'whatsapp', whatsapp_status: 'delivered' })
    await post({ statuses: [{ id, status: 'read' }] })
    await post({ statuses: [{ id, status: 'played' }, { id: 'wamid.unknown', status: 'read' }] })
    expect((await only()).whatsapp_status).toBe('read')
  })

  it('turn a message that never arrived into one to call about', async () => {
    const id = await sent()
    await post({ statuses: [{ id, status: 'failed', errors: [{ code: 131026 }] }] })
    expect(await only()).toMatchObject({ outcome: 'failed', whatsapp_status: 'failed', problem: 'This number could not be reached on WhatsApp.' })
    expect((await call('GET', '/alerts/log', admin)).json().toCall).toBe(1)
  })

  it('pass on STOP and START, and nothing else', async () => {
    const wants = async () => (await db()<{ w: boolean }[]>`select whatsapp_alerts as w from guardian where phone = '+919800000001'`)[0]!.w
    await post({ messages: [{ from: '919800000001', text: { body: 'When does the school bus stop?' } }] })
    expect(await wants()).toBe(true)
    await post({ messages: [{ from: '919800000001', text: { body: ' Stop. ' } }] })
    expect(await wants()).toBe(false)
    await post({ messages: [{ from: '919800000001', text: { body: 'START' } }] })
    expect(await wants()).toBe(true)
  })
})

describe('quiet hours', () => {
  const clock = async (at: string) => {
    const [row] = await withContext({ tenantId: fixture.tenantId, userId: null }, (tx) => tx<{ t: string }[]>`
      select to_char(after_quiet_hours(${at}::text::timestamp at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata', 'DD HH24:MI') as t`)
    return row!.t
  }

  it('hold an alert until they end, over midnight or not', async () => {
    await call('PUT', '/alerts/settings', owner, settings({ quietFrom: '21:00', quietTo: '07:00' }))
    expect(await clock('2027-01-05 20:59')).toBe('05 20:59')
    expect(await clock('2027-01-05 21:00')).toBe('06 07:00')
    expect(await clock('2027-01-06 06:59')).toBe('06 07:00')
    expect(await clock('2027-01-06 07:00')).toBe('06 07:00')
    await call('PUT', '/alerts/settings', owner, settings({ quietFrom: '13:00', quietTo: '14:00' }))
    expect(await clock('2027-01-05 13:30')).toBe('05 14:00')
    expect(await clock('2027-01-05 23:30')).toBe('05 23:30')
    await call('PUT', '/alerts/settings', owner, settings())
    expect(await clock('2027-01-05 23:30')).toBe('05 23:30')
  })

  it('are 9 at night to 7 in the morning for a school that has not chosen', async () => {
    await db()`delete from alert_setting`
    expect(await clock('2027-01-05 23:30')).toBe('06 07:00')
    expect((await call('GET', '/alerts/settings', admin)).json()).toMatchObject({ quietFrom: '21:00', quietTo: '07:00', whatsappOn: false })
  })

  it('do not hold an absence or an urgent notice', async () => {
    // Quiet all day but for a minute, whenever this runs.
    const [t] = await db()<{ a: string; b: string }[]>`
      select to_char((now() at time zone 'Asia/Kolkata') - interval '2 hours', 'HH24:MI') as a, to_char((now() at time zone 'Asia/Kolkata') + interval '2 hours', 'HH24:MI') as b`
    await call('PUT', '/alerts/settings', owner, settings({ quietFrom: t!.a, quietTo: t!.b }))
    const notice = async (priority: string) => {
      const id = (await call('POST', '/notices', admin, { title: priority, body: 'x', priority, audiences: [{ type: 'role', roleKey: 'guardian' }] })).json().id
      await call('POST', `/notices/${id}/publish`, admin)
    }
    await mark('present')
    await db()`truncate alert`
    await notice('normal')
    await notice('urgent')
    await mark('absent')
    const waits = await db()<{ what: string; held: boolean }[]>`
      select coalesce(params ->> 'title', kind) as what, send_after > now() + interval '1 hour' as held from alert order by 1`
    expect(Object.fromEntries(waits.map((w) => [w.what, w.held]))).toEqual({ absent: false, normal: true, urgent: false })
  })
})

describe('who got it', () => {
  it('lists those to call first, and leaves out a family where the other parent got it', async () => {
    await call('PUT', '/alerts/settings', owner, settings({ whatsappOn: false }))
    await absent()
    await send()
    const log = async () => (await call('GET', '/alerts/log?kind=absent', admin)).json()
    expect(await log()).toMatchObject({ total: 1, toCall: 1, noLogin: [] })
    expect((await log()).data[0]).toMatchObject({ child: 'Kiran', state: 'no_phone', toCall: true, phone: '+919800000001' })

    await createGuardian({ tenantId: fixture.tenantId, email: 'dad@test.school', studentIds: [kid.studentId] })
    await call('PUT', '/devices', await login(app, 'dad@test.school'), { token: 'dads-phone', platform: 'android' })
    await absent()
    await send()
    expect(await log()).toMatchObject({ total: 2, toCall: 0 })
    await db()`delete from student_guardian where guardian_id = (select id from guardian where user_id = (select id from app_user where email = 'dad@test.school'))`
    expect((await call('GET', `/alerts/log?date=${schoolDay(-1)}`, admin)).json().total).toBe(0)
  })

  it('names absent children whose parents have no sign-in', async () => {
    const lone = await createStudentWithEnrolment({ fixture, admissionNo: 'WA-2', firstName: 'Mina', sectionId: fixture.sectionA })
    await call('POST', '/attendance/register', teacher, { sectionId: fixture.sectionA, date: schoolDay(), entries: [{ enrolmentId: lone.enrolmentId, status: 'absent' }] })
    const { noLogin } = (await call('GET', '/alerts/log', admin)).json()
    expect(noLogin.map((n: { child: string }) => n.child)).toEqual([expect.stringContaining('Mina')])
    await call('POST', '/attendance/register', teacher, { sectionId: fixture.sectionA, date: schoolDay(), entries: [{ enrolmentId: lone.enrolmentId, status: 'present' }] })
  })

  it('shows a notice’s own list to whoever wrote it, with who opened it', async () => {
    const write = async (cookie: string) => {
      const id = (await call('POST', '/notices', cookie, { title: 'Trip', body: 'x', audiences: [{ type: 'section', sectionId: fixture.sectionA }] })).json().id as string
      await call('POST', `/notices/${id}/publish`, cookie)
      return id
    }
    const mine = await write(teacher)
    const office = await write(admin)
    await send()
    const log = (id: string, cookie: string) => call('GET', `/alerts/log?noticeId=${id}`, cookie)
    expect((await log(mine, teacher)).json()).toMatchObject({ notice: { title: 'Trip' }, total: 1, opened: 0, toCall: 1 })
    await call('GET', `/notices/${mine}`, parent)
    expect((await log(mine, teacher)).json()).toMatchObject({ opened: 1, toCall: 0 })
    expect((await log(office, teacher)).statusCode).toBe(403)
    expect((await log(mine, parent)).statusCode).toBe(403)
    expect((await call('GET', '/alerts/log', teacher)).statusCode).toBe(403)
  })
})

describe('alert settings', () => {
  it('let the principal choose, but only BlackPrism switch WhatsApp on or raise the limit', async () => {
    const put = (cookie: string, body: object) => call('PUT', '/alerts/settings', cookie, body)
    expect((await put(admin, settings({ whatsappKinds: ['absent', 'notice'], whatsappLanguage: 'bn' }))).statusCode).toBe(200)
    expect((await put(admin, settings({ whatsappDailyLimit: 5000 }))).statusCode).toBe(403)
    expect((await put(admin, settings({ whatsappOn: false }))).statusCode).toBe(403)
    expect((await put(teacher, settings())).statusCode).toBe(403)
    expect((await put(admin, settings({ quietFrom: '21:00' }))).statusCode).toBe(400)
    expect((await put(admin, settings({ whatsappKinds: ['homework'] }))).statusCode).toBe(400)
    const now = (await call('GET', '/alerts/settings', admin)).json()
    expect(now).toMatchObject({ whatsappKinds: ['absent', 'notice'], whatsappLanguage: 'bn', canSwitchWhatsapp: false, whatsappReports: true })
    expect(now.messages[0].text.en).toBe('Attendance: Riya is marked absent today at Test School. If your child should be at school, please call the office. Reply STOP to stop these messages.')
  })

  it('reach the fee reminder, which says who gets WhatsApp', async () => {
    const [u] = await db()<{ id: string }[]>`select id from app_user limit 1`
    await db()`insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, due_date, gross_amount, created_by)
               values (${fixture.tenantId}, ${fixture.sessionId}, ${kid.enrolmentId}, 'W-1', current_date, 100, ${u!.id})`
    const preview = async () => (await call('POST', '/fees/remind/preview', admin, { studentIds: [kid.studentId] })).json()
    expect(await preview()).toMatchObject({ byWhatsApp: [], whatsappMessage: null, noPhone: [expect.stringContaining('Kiran')] })
    await call('PUT', '/alerts/settings', owner, settings({ whatsappKinds: ['fee_reminder'] }))
    expect(await preview()).toMatchObject({ byWhatsApp: [expect.stringContaining('Kiran')], noPhone: [], whatsappLeft: 100 })
    await call('POST', '/fees/remind', admin, { studentIds: [kid.studentId] })
    await send()
    expect(capturedWhatsApps()[0]!.template).toBe('edunova_fee_reminder')
    const row = (await call('GET', '/fees/outstanding', admin)).json().data[0]
    expect(row.reminderResult).toBe('sent')
  })
})

describe('the messages given to Meta', () => {
  it('follow Meta’s rules and match the document', () => {
    const doc = readFileSync(new URL('../../docs/WHATSAPP-TEMPLATES.md', import.meta.url), 'utf8')
    for (const [kind, message] of Object.entries(WHATSAPP_MESSAGES)) {
      const count = message.values({ child: 'a', amount: 'a', receiptNo: 'a', exam: 'a', title: 'a' }, 'a').length
      expect(doc).toContain(`edunova_${kind}`)
      for (const body of Object.values(message.body)) {
        expect(body).not.toMatch(/^\{\{|\}\}$/)
        expect(body.length).toBeLessThan(1024)
        expect([...body.matchAll(/\{\{(\d)\}\}/g)].map((m) => Number(m[1]))).toEqual(Array.from({ length: count }, (_, i) => i + 1))
        expect(doc).toContain(body)
      }
    }
  })
})

describe('the real WhatsApp driver', () => {
  afterEach(() => {
    vi.stubEnv('WHATSAPP_DRIVER', 'capture')
    vi.unstubAllGlobals()
    resetEnvCache()
  })
  const reply = (status: number, body: object) => {
    vi.stubEnv('WHATSAPP_DRIVER', 'cloud')
    vi.stubEnv('WHATSAPP_TOKEN', 'test-token')
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '1234567890')
    resetEnvCache()
    const mock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', mock)
    return mock
  }
  const msg = { to: '+919800000001', template: 'edunova_absent', language: 'bn', values: ['Kiran', 'Test School'] }

  it('sends the approved template and keeps Meta’s id', async () => {
    const mock = reply(200, { messages: [{ id: 'wamid.1', message_status: 'accepted' }] })
    expect(await sendWhatsAppAlert(msg)).toEqual({ result: 'sent', id: 'wamid.1' })
    expect(JSON.parse(mock.mock.calls[0]![1].body)).toMatchObject({
      to: '919800000001',
      template: { name: 'edunova_absent', language: { code: 'bn' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Kiran' }, { type: 'text', text: 'Test School' }] }] },
    })
  })

  it('tells a pause from a refusal, and never logs the number', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    reply(400, { error: { code: 131056, message: 'pair rate limit 919800000001' } })
    expect((await sendWhatsAppAlert(msg)).result).toBe('retry')
    reply(404, { error: { code: 132001, message: 'no template' } })
    expect(await sendWhatsAppAlert(msg)).toEqual({ result: 'refused', problem: 'Meta has not approved this message yet.' })
    reply(503, {})
    expect((await sendWhatsAppAlert(msg)).result).toBe('retry')
    expect(JSON.stringify(log.mock.calls)).not.toContain('919800000001')
    log.mockRestore()
  })
})
