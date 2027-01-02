import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { THINGS } from '../src/modules/history/words.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

type Part = { text: string; about: string; more: number }
type Save = { at: string; byId: string | null; by: string; role: string | null; canOpen: boolean; parts: Part[] }
type Change = { label: string; before: string | null; after: string | null; hidden?: true }

let app: FastifyInstance
let fixture: Fixture
let adminId: string
const cookie: Record<string, string> = {}
const child: Record<string, { studentId: string; enrolmentId: string }> = {}

const call = (method: 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE', url: string, who = 'admin', payload?: object) =>
  app.inject({ method, url, headers: { cookie: cookie[who]! }, ...(payload ? { payload } : {}) })
const feed = async (query = '') => {
  const res = await call('GET', `/history${query}`)
  expect(res.statusCode, res.body).toBe(200)
  return res.json() as { data: Save[]; next: string | null; student: { name: string } | null; people: { id: string; name: string }[] }
}
const open = async (save: Save, extra = '') => {
  const res = await call('GET', `/history/save?at=${save.at}${save.byId ? `&by=${save.byId}` : ''}${extra}`)
  expect(res.statusCode, res.body).toBe(200)
  return res.json() as { total: number; data: { verb: string; text: string; about: string; changes: Change[] }[] }
}

beforeAll(async () => {
  fixture = await resetSchool()
  for (const [name, section] of [['anil', fixture.sectionA], ['bina', fixture.sectionA], ['chand', fixture.sectionB]] as const) {
    child[name] = await createStudentWithEnrolment({ fixture, admissionNo: `ADM-${name}`, firstName: name, sectionId: section })
  }
  adminId = await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  await createGuardian({ tenantId: fixture.tenantId, email: 'mum@test.school', studentIds: [child.anil!.studentId] })
  app = await makeApp()
  for (const who of ['admin', 'bursar', 'teacher', 'mum']) cookie[who] = await login(app, `${who}@test.school`)
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('who may read the history', () => {
  it('is the principal and nobody below', async () => {
    for (const who of ['bursar', 'teacher', 'mum']) {
      for (const url of ['/history', `/history?studentId=${child.anil!.studentId}`, '/history/save?at=2027-01-01T00:00:00.000000Z']) {
        expect((await call('GET', url, who)).statusCode, `${who} ${url}`).toBe(403)
      }
    }
    expect((await app.inject({ method: 'GET', url: '/history' })).statusCode).toBe(401)
    expect((await call('GET', '/history')).statusCode).toBe(200)
  })

  it('cannot be changed through the server’s own account', async () => {
    await expect(db()`update audit_log set actor_label = 'Somebody else'`).rejects.toThrow(/append-only/)
    await expect(db()`delete from audit_log`).rejects.toThrow(/append-only/)
  })
})

describe('the list', () => {
  it('shows a whole register as one line, and opens it child by child', async () => {
    const res = await call('POST', '/attendance/register', 'admin', {
      sectionId: fixture.sectionA, date: schoolDay(),
      entries: [{ enrolmentId: child.anil!.enrolmentId, status: 'present' }, { enrolmentId: child.bina!.enrolmentId, status: 'absent' }],
    })
    expect(res.statusCode, res.body).toBeLessThan(300)
    const [save] = (await feed('?what=attendance')).data
    expect(save).toMatchObject({ by: 'admin', role: 'Principal', canOpen: true })
    expect(save!.parts[0]).toMatchObject({ text: '2 attendance marks made', more: 1 })
    const opened = await open(save!)
    expect(opened.total).toBe(2)
    expect(opened.data.find((r) => r.about.startsWith('bina'))).toMatchObject({ about: expect.stringContaining('Grade 10 A'), changes: [{ label: 'Status', before: null, after: 'Absent' }] })
  })

  it('shows what a detail was before and what it is now', async () => {
    await call('PATCH', `/students/${child.anil!.studentId}`, 'admin', { lastName: 'Roy' })
    const save = (await feed('?what=students')).data[0]!
    expect(save.parts[0]).toEqual({ text: 'Student changed', about: 'anil Roy, ADM-anil', more: 0 })
    expect((await open(save)).data[0]!.changes).toEqual([{ label: 'Last name', before: null, after: 'Roy' }])
  })

  it('shows a new bill once, with its final amount, and a later change as a change', async () => {
    const head = (await call('POST', '/fees/heads', 'admin', { name: 'Tuition' })).json() as { id: string }
    const plan = await call('POST', '/fees/structures', 'admin', {
      name: 'Term 1', classLevelId: fixture.classId,
      instalments: [{ name: 'Payment 1', dueDate: schoolDay(30), items: [{ feeHeadId: head.id, amount: 500 }] }, { name: 'Payment 2', dueDate: schoolDay(60), items: [{ feeHeadId: head.id, amount: 500 }] }],
    })
    expect(plan.statusCode, plan.body).toBeLessThan(300)
    const billed = await call('POST', '/fees/assign', 'admin', { feeStructureId: plan.json().id, sectionId: fixture.sectionB })
    expect(billed.statusCode, billed.body).toBeLessThan(300)
    const save = (await feed('?what=fees')).data[0]!
    expect(save.parts.map((p) => p.text)).toEqual(['2 bills added', 'Fee plan for a student given'])
    const opened = await open(save, '&what=fees')
    expect(opened.total).toBe(3)
    expect(opened.data.map((r) => r.verb)).toEqual(['insert', 'insert', 'insert'])
    expect(opened.data[0]!.changes).toContainEqual({ label: 'Amount to pay', before: null, after: '₹500' })

    await db().begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${fixture.tenantId}, true), set_config('app.user_id', ${adminId}, true)`
      await tx`update invoice set due_date = due_date + 1 where enrolment_id = ${child.chand!.enrolmentId}`
    })
    const later = (await feed('?what=fees')).data[0]!
    expect(later.parts.map((p) => p.text)).toEqual(['2 bills changed'])
    expect((await open(later)).data[0]!.changes).toMatchObject([{ label: 'Due date' }])
  })

  it('leaves signing in out of the changes, and shows it when asked', async () => {
    const all = await feed()
    expect(all.data.flatMap((s) => s.parts.map((p) => p.text)).join()).not.toMatch(/Signed in|Sign-in account changed/)
    const signIns = await feed('?what=signins')
    expect(signIns.data.length).toBeGreaterThanOrEqual(4)
    expect(signIns.data[0]).toMatchObject({ canOpen: false, parts: [{ text: 'Signed in' }] })
    await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'nobody@test.school', password: 'wrong-password' } })
    expect((await feed('?what=signins')).data[0]).toMatchObject({ by: 'Not signed in', role: null, parts: [{ text: 'Sign-in failed', about: 'email not known' }] })
  })

  it('narrows to one person or one day, and refuses nonsense', async () => {
    expect((await feed(`?who=${adminId}`)).data.every((s) => s.byId === adminId)).toBe(true)
    expect((await feed(`?day=${schoolDay()}`)).data.length).toBeGreaterThan(0)
    expect((await feed(`?day=${schoolDay(-3)}`)).data).toEqual([])
    for (const bad of ['?what=everything', '?day=yesterday', '?who=me', '?before=2027-01-01']) expect((await call('GET', `/history${bad}`)).statusCode, bad).toBe(400)
    expect((await feed()).people.map((p) => p.name)).toEqual(['admin', 'bursar', 'teacher'])
  })

  it('turns pages without losing or repeating a save', async () => {
    for (let i = 0; i < 45; i++) await db()`update student set city = ${`Town ${i}`} where id = ${child.chand!.studentId}`.catch(() => undefined)
    // Written without a signed-in person, so stamped with no school: give them one, as a timer does.
    for (let i = 0; i < 45; i++) {
      await db().begin(async (tx) => {
        await tx`select set_config('app.tenant_id', ${fixture.tenantId}, true)`
        await tx`update student set city = ${`Place ${i}`} where id = ${child.chand!.studentId}`
      })
    }
    const seen: string[] = []
    let next: string | null = null
    do {
      const page: Awaited<ReturnType<typeof feed>> = await feed(`?what=students${next ? `&before=${next}` : ''}`)
      seen.push(...page.data.map((s) => s.at))
      next = page.next
    } while (next)
    expect(new Set(seen).size).toBe(seen.length)
    expect([...seen].sort().reverse()).toEqual(seen)
    expect(seen.length).toBeGreaterThanOrEqual(46)
    expect((await feed('?what=students')).data[0]).toMatchObject({ by: 'EduNova, by itself', byId: null })
  })
})

describe('one child', () => {
  it('has their own history, with the parent and nobody else’s', async () => {
    const added = await call('POST', `/students/${child.bina!.studentId}/guardians`, 'admin', { firstName: 'Mita', lastName: 'Das', phone: '9800000123', relation: 'mother' })
    expect(added.statusCode, added.body).toBeLessThan(300)
    const his = await feed(`?studentId=${child.bina!.studentId}`)
    expect(his.student).toMatchObject({ name: 'bina' })
    expect(his.data[0]!.parts.map((p) => p.text)).toEqual(['Parent added', 'Parent’s link to a child added'])
    const register = his.data.find((s) => s.parts[0]!.text.startsWith('Attendance mark'))!
    expect(register.parts[0]).toMatchObject({ text: 'Attendance mark made', more: 0 })
    const opened = await open(register, `&studentId=${child.bina!.studentId}`)
    expect(opened.data.map((r) => r.about)).toEqual([expect.stringContaining('bina')])
    expect((await call('GET', `/history?studentId=${fixture.sectionA}`)).statusCode).toBe(404)
  })

  it('shows that a parent’s number changed, which is their sign-in', async () => {
    const [g] = await db()<{ id: string }[]>`select guardian_id as id from student_guardian where student_id = ${child.bina!.studentId}`
    await db().begin(async (tx) => {
      await tx`select set_config('app.tenant_id', ${fixture.tenantId}, true), set_config('app.user_id', ${adminId}, true)`
      await tx`update guardian set phone = '+919800000999' where id = ${g!.id}`
    })
    const save = (await feed(`?studentId=${child.bina!.studentId}`)).data[0]!
    expect(save).toMatchObject({ by: 'admin', parts: [{ text: 'Parent changed', about: 'Mita Das' }] })
    expect((await open(save)).data[0]!.changes).toEqual([{ label: 'Mobile number', before: '+919800000123', after: '+919800000999' }])
  })
})

describe('what stays hidden', () => {
  it('says a disability or medical note changed without showing it', async () => {
    await call('PUT', '/government/students', 'admin', { dryRun: false, rows: [{ admissionNo: 'ADM-bina', specialNeeds: 'Yes', impairment: 'Low vision', motherTongue: 'Bengali' }] })
    const save = (await feed('?what=students')).data[0]!
    const res = await call('GET', `/history/save?at=${save.at}&by=${save.byId}`)
    expect(res.body).not.toContain('Low vision')
    const changes = (res.json() as Awaited<ReturnType<typeof open>>).data[0]!.changes
    expect(changes).toContainEqual({ label: 'Type of impairment', before: null, after: null, hidden: true })
    expect(changes).toContainEqual({ label: 'Mother tongue', before: null, after: 'Bengali' })
  })

  it('never carries a password or a secret, in any list', async () => {
    for (const what of ['all', 'staff', 'signins', 'private']) {
      const { data } = await feed(`?what=${what}`)
      let text = JSON.stringify(data)
      for (const save of data.filter((s) => s.canOpen).slice(0, 15)) text += JSON.stringify(await open(save))
      expect(text, what).not.toMatch(/argon2|scrypt|\$2[aby]\$|password_hash|mfa_secret|recovery/i)
    }
  })

  it('reads a note kept the old way, as text', async () => {
    await db()`insert into audit_log (tenant_id, actor_user_id, actor_label, action, entity_type, entity_id, after_data)
      values (${fixture.tenantId}, ${adminId}, 'admin', 'sensitive_read', 'student', ${child.anil!.studentId}, to_jsonb(${JSON.stringify({ what: 'medical notes' })}::text))`
    expect((await feed('?what=private')).data[0]!.parts[0]).toMatchObject({ text: 'Private details opened', about: 'anil Roy, Medical notes' })
  })
})

it('has words for every table whose changes are kept', async () => {
  const rows = await db()<{ name: string }[]>`
    select distinct c.relname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid where p.proname = 'audit_row_change'`
  expect(rows.map((r) => r.name).filter((n) => !THINGS[n])).toEqual([])
})
