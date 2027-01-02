import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

/** Giving a student less to pay, and putting a wrong fee plan right. */
let app: FastifyInstance
let fixture: Fixture
let admin: string, bursar: string, teacher: string
let tuition: string, bus: string
let kid: { studentId: string; enrolmentId: string }
let other: { studentId: string; enrolmentId: string }
let n = 0

type Bill = { id: string; title: string; dueDate: string; status: string; grossAmount: string; concessionAmount: string; netAmount: string; balanceAmount: string }
const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie = admin, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const ledger = async (who = kid) => (await call('GET', `/fees/student/${who.studentId}`, bursar)).json()
const bills = async (who = kid): Promise<Bill[]> => (await ledger(who)).invoices
const nets = async (who = kid) => (await bills(who)).map((b) => b.netAmount)
const pay = (amount: string, who = kid) => call('POST', '/fees/collect', bursar, { studentId: who.studentId, amount, method: 'cash' })

const parts = (amounts: [string, string?][], from = 10) => amounts.map(([t, b], i) => ({
  name: `Payment ${i + 1}`, dueDate: schoolDay(from + i * 30),
  items: [{ feeHeadId: tuition, amount: t }, ...(b ? [{ feeHeadId: bus, amount: b }] : [])],
}))
async function billed(amounts: [string, string?][], name = `Plan ${n}`) {
  const id = (await call('POST', '/fees/structures', admin, { name, instalments: parts(amounts) })).json().id as string
  await call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: id })
  return { id, name }
}
async function kind(type: 'percent' | 'fixed', value: string, name = `Kind ${n} ${type} ${value}`) {
  return (await call('POST', '/fees/concessions', admin, { name, type, value })).json().id as string
}
const give = (concessionId: string, over: object = {}, who = kid, query = '') =>
  call('POST', `/fees/student/${who.studentId}/concessions${query}`, bursar, { concessionId, reason: 'Brother in Class 3', ...over })

beforeAll(async () => {
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'bursar@test.school', role: 'accountant' })
  await createUser({ tenantId: fixture.tenantId, email: 'teacher@test.school', role: 'teacher' })
  app = await makeApp()
  admin = await login(app, 'admin@test.school')
  bursar = await login(app, 'bursar@test.school')
  teacher = await login(app, 'teacher@test.school')
  const head = async (name: string) => (await call('POST', '/fees/heads', admin, { name })).json().id as string
  tuition = await head('Tuition')
  bus = await head('Bus')
})
beforeEach(async () => {
  n += 1
  await db()`update enrolment set status = 'withdrawn' where section_id = ${fixture.sectionA}`
  kid = await createStudentWithEnrolment({ fixture, admissionNo: `C-${n}`, firstName: `Kid${n}`, sectionId: fixture.sectionA })
  other = await createStudentWithEnrolment({ fixture, admissionNo: `O-${n}`, firstName: `Other${n}`, sectionId: fixture.sectionA })
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('kinds of concession', () => {
  it('are named by the school, and keep their amount once given', async () => {
    const id = await kind('percent', '10', 'Sibling')
    expect((await call('POST', '/fees/concessions', admin, { name: 'Sibling', type: 'fixed', value: '5' })).statusCode).toBe(409)
    expect((await call('POST', '/fees/concessions', admin, { name: 'Too much', type: 'percent', value: '101' })).statusCode).toBe(400)
    expect((await call('POST', '/fees/concessions', admin, { name: 'Nothing', type: 'fixed', value: '0' })).statusCode).toBe(400)
    const put = (over: object) => call('PUT', `/fees/concessions/${id}`, admin, { name: 'Sibling', type: 'percent', value: '10', offered: true, ...over })
    expect((await put({ value: '15' })).statusCode).toBe(200)
    expect((await give(id)).statusCode).toBe(201)
    expect((await put({ value: '20' })).json().error.code).toBe('concession_in_use')
    expect((await put({ name: 'Brother or sister', value: '15', offered: false })).statusCode).toBe(200)
    const listed = (await call('GET', '/fees/concessions', bursar)).json().data.find((c: { id: string }) => c.id === id)
    expect(listed).toMatchObject({ name: 'Brother or sister', value: '15.00', offered: false, students: 1 })
    // No longer offered, but whoever has it keeps it on the next bill.
    expect((await give(id, {}, other)).statusCode).toBe(400)
    await billed([['1000']])
    expect(await nets()).toEqual(['850.00'])
    expect(await nets(other)).toEqual(['1000.00'])
  })
})

describe('giving a concession', () => {
  it('shows what it would do, changing nothing, and then does just that', async () => {
    await billed([['1000', '200'], ['1000', '200'], ['1000', '200']])
    await pay('1200')
    const id = await kind('percent', '10')
    const audits = async () => (await db()`select count(*)::int as n from audit_log`)[0]!.n
    const before = await audits()
    const shown = await give(id, { reason: undefined }, kid, '?preview=true')
    expect(shown.statusCode).toBe(200)
    expect(shown.json()).toEqual({ bills: 2, before: '2400.00', after: '2160.00', paidBills: 1 })
    expect(await nets()).toEqual(['1200.00', '1200.00', '1200.00'])
    expect(await audits()).toBe(before)

    const done = await give(id)
    expect(done.statusCode).toBe(201)
    expect(done.json()).toEqual(shown.json())
    expect(await nets()).toEqual(['1200.00', '1080.00', '1080.00'])
    expect(await nets(other)).toEqual(['1200.00', '1200.00', '1200.00'])
    expect((await ledger()).concessions).toMatchObject([{ type: 'percent', value: '10.00', feeName: null, reason: 'Brother in Class 3' }])
    expect((await ledger()).totals.outstanding).toBe('2160.00')
  })

  it('needs a reason, the right person, and one at a time for each fee', async () => {
    await billed([['1000', '200']])
    const [ten, all] = [await kind('percent', '10'), await kind('percent', '100')]
    expect((await give(ten, { reason: '' })).statusCode).toBe(400)
    expect((await call('POST', `/fees/student/${kid.studentId}/concessions`, teacher, { concessionId: ten, reason: 'My friend' })).statusCode).toBe(403)
    expect((await call('GET', '/fees/concessions/given', teacher)).statusCode).toBe(403)
    expect((await give(ten)).statusCode).toBe(201)
    expect((await give(all)).json().error.code).toBe('has_concession')
    // The one for a single fee goes before the one for all.
    expect((await give(all, { feeHeadId: bus })).statusCode).toBe(201)
    expect((await give(ten, { feeHeadId: bus })).statusCode).toBe(409)
    expect(await nets()).toEqual(['900.00'])
  })

  it('takes a fixed amount off once for the year, over every fee and plan', async () => {
    await billed([['1000', '500'], ['1000', '500']], `First ${n}`)
    await give(await kind('fixed', '2000'))
    expect((await bills()).map((b) => b.concessionAmount)).toEqual(['1500.00', '500.00'])
    await billed([['700']], `Second ${n}`)
    expect((await bills()).reduce((sum, b) => sum + Number(b.concessionAmount), 0)).toBe(2000)
  })

  it('counts what paid bills have had towards a fixed amount', async () => {
    await billed([['1000'], ['1000'], ['1000']])
    await give(await kind('fixed', '1500'))
    expect(await nets()).toEqual(['0.00', '500.00', '1000.00'])
    await pay('100')
    await billed([['300']], `Extra ${n}`)
    expect((await bills()).map((b) => b.concessionAmount).sort()).toEqual(['0.00', '1000.00', '500.00', '0.00'].sort())
  })

  it('leaves a full concession with nothing to pay, and brings the bills back when it is taken away', async () => {
    await billed([['1000'], ['1000']])
    await give(await kind('percent', '100'))
    expect((await bills()).map((b) => b.status)).toEqual(['paid', 'paid'])
    expect((await pay('10')).json().error.code).toBe('nothing_due')
    const [has] = (await ledger()).concessions
    const url = `/fees/student/${kid.studentId}/concessions/${has.id}/remove`
    expect((await call('POST', `${url}?preview=true`, bursar)).json()).toEqual({ bills: 2, before: '0.00', after: '2000.00', paidBills: 0 })
    expect((await call('POST', url, teacher)).statusCode).toBe(403)
    expect((await call('POST', url, bursar)).statusCode).toBe(200)
    expect((await bills()).map((b) => [b.status, b.netAmount])).toEqual([['issued', '1000.00'], ['issued', '1000.00']])
    expect((await call('POST', url, bursar)).statusCode).toBe(404)
  })

  it('can wait for the bills: it comes off when the class is billed', async () => {
    await give(await kind('percent', '25'), { feeHeadId: tuition })
    await billed([['1000', '200']])
    expect(await nets()).toEqual(['950.00'])
    const given = (await call('GET', '/fees/concessions/given', bursar)).json().data.find((r: { studentId: string }) => r.studentId === kid.studentId)
    expect(given).toMatchObject({ takenOff: '250.00', concessions: [{ value: '25.00', feeName: 'Tuition' }] })
  })

  it('never leaves a bill overpaid when a payment comes at the same moment', async () => {
    await billed([['1000'], ['1000'], ['1000']])
    const half = await kind('percent', '50')
    const [paid, gave] = await Promise.all([pay('1500'), give(half)])
    expect(gave.statusCode).toBe(201)
    // Either order is right. What may not happen is money on a bill for more than it asks.
    const after = await bills()
    expect(after.every((b) => Number(b.balanceAmount) >= 0)).toBe(true)
    const [odd] = await db()<{ n: number }[]>`select count(*)::int as n from invoice_balance where enrolment_id = ${kid.enrolmentId} and fine_amount > 0`
    expect(odd!.n).toBe(0)
    expect([200, 201]).toContain(paid.statusCode)
  })
})

describe('correcting a plan', () => {
  it('moves unpaid bills to the new amounts and dates, and leaves paid ones', async () => {
    const plan = await billed([['1000', '200'], ['1000', '200']])
    await pay('50')
    await give(await kind('percent', '10'), {}, other)
    const fixed = parts([['800'], ['900', '300']], 20)
    const put = (query = '') => call('PUT', `/fees/structures/${plan.id}${query}`, admin, { name: `${plan.name} fixed`, instalments: fixed })
    const shown = (await put('?preview=true')).json()
    // Kid: 1200 to 1200 (new date). Other: 1080 to 720, 1080 to 1080 (new date).
    expect(shown).toEqual({ bills: 3, before: '3360.00', after: '3000.00', paidBills: 1 })
    expect(await nets(other)).toEqual(['1080.00', '1080.00'])

    expect((await put()).json()).toEqual(shown)
    expect((await bills()).map((b) => [b.netAmount, b.dueDate])).toEqual([['1200.00', schoolDay(10)], ['1200.00', schoolDay(50)]])
    expect((await bills(other)).map((b) => [b.netAmount, b.dueDate, b.title])).toEqual([
      ['720.00', schoolDay(20), `${plan.name} fixed, Payment 1`], ['1080.00', schoolDay(50), `${plan.name} fixed, Payment 2`],
    ])
    // Saving the same thing again is not a change.
    expect((await put()).json().bills).toBe(0)
  })

  it('keeps the class and the number of payments once anyone is billed', async () => {
    const plan = await billed([['1000'], ['1000']])
    const put = (body: object, id = plan.id) => call('PUT', `/fees/structures/${id}`, admin, { name: plan.name, ...body })
    expect((await put({ instalments: parts([['1000']]) })).json().error.code).toBe('plan_billed')
    expect((await put({ classLevelId: fixture.classId, instalments: parts([['1000'], ['1000']]) })).statusCode).toBe(409)
    expect((await call('DELETE', `/fees/structures/${plan.id}`)).json().error.code).toBe('plan_billed')
    expect((await call('PUT', `/fees/structures/${plan.id}`, teacher, { name: 'x', instalments: parts([['1']]) })).statusCode).toBe(403)

    // Nobody billed: anything can change, and it can go.
    const draft = (await call('POST', '/fees/structures', admin, { name: `Draft ${n}`, instalments: parts([['1'], ['2'], ['3']]) })).json().id
    expect((await put({ name: plan.name, instalments: parts([['5']]) }, draft)).statusCode).toBe(409)
    expect((await put({ name: `Draft ${n}`, classLevelId: fixture.classId, items: [{ feeHeadId: bus, amount: '5' }], dueDate: schoolDay(5) }, draft)).statusCode).toBe(200)
    const listed = (await call('GET', '/fees/structures')).json().data.find((p: { id: string }) => p.id === draft)
    expect(listed).toMatchObject({ totalAmount: '5.00', classLevelId: fixture.classId, instalments: [{ name: 'Full payment', items: [{ feeHeadId: bus, amount: '5.00' }] }] })
    expect((await call('DELETE', `/fees/structures/${draft}`)).statusCode).toBe(200)
    expect((await call('DELETE', `/fees/structures/${draft}`)).statusCode).toBe(404)
  })

  it('takes bills back from a class, but not from a family that has paid', async () => {
    await createGuardian({ tenantId: fixture.tenantId, email: `family${n}@test.school`, studentIds: [other.studentId] })
    const plan = await billed([['1000'], ['1000']])
    await pay('10')
    const url = `/fees/structures/${plan.id}/take-back`
    const body = { sectionId: fixture.sectionA, reason: 'Wrong class' }
    expect((await call('POST', url, admin, { ...body, reason: '' })).statusCode).toBe(400)
    expect((await call('POST', url, admin, { reason: 'Nobody named' })).statusCode).toBe(400)
    const waiting = () => db()`select 1 from alert where dedupe_key = ${`bill:${plan.id}:${other.enrolmentId}`} and outcome is null`
    expect(await waiting()).toHaveLength(1)
    const expected = { students: 1, bills: 2, amount: '2000.00', kept: [`Kid${n}`] }
    const shown = (await call('POST', `${url}?preview=true`, admin, body)).json()
    expect({ ...shown, kept: shown.kept.map((k: string) => k.split(' ')[0]) }).toEqual(expected)
    expect(await bills(other)).toHaveLength(2)

    expect((await call('POST', url, admin, body)).json()).toEqual(shown)
    expect(await bills(other)).toHaveLength(0)
    expect((await ledger(other)).totals.outstanding).toBe('0')
    expect(await bills()).toHaveLength(2)
    const kept = await db()`select cancelled_reason from invoice where enrolment_id = ${other.enrolmentId}`
    expect(kept.map((k) => k.cancelled_reason)).toEqual(['Wrong class', 'Wrong class'])
    expect(await waiting()).toHaveLength(0)

    // Billed again, with new numbers, and only the one without bills.
    expect((await call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: plan.id })).json()).toEqual({ created: 1, skipped: 1 })
    expect(await bills(other)).toHaveLength(2)
    expect((await call('POST', url, admin, { studentId: other.studentId, reason: 'Leaving soon' })).json()).toMatchObject({ students: 1, bills: 2 })
    expect((await call('POST', url, admin, { studentId: other.studentId, reason: 'Leaving soon' })).json().error.code).toBe('not_billed')
  })

  it('lets a bill change again after its only payment bounced', async () => {
    const plan = await billed([['1000']])
    const paymentId = (await pay('1000')).json().paymentId
    await call('POST', `/fees/payments/${paymentId}/reverse`, admin, { reason: 'Cheque bounced' })
    await call('PUT', `/fees/structures/${plan.id}`, admin, { name: plan.name, instalments: parts([['600']]) })
    expect(await nets()).toEqual(['600.00'])
  })

  it('bills one class for two plans at the same moment', async () => {
    const made = await Promise.all(['A', 'B', 'C'].map(async (x) =>
      (await call('POST', '/fees/structures', admin, { name: `${x} ${n}`, instalments: parts([['100']]) })).json().id as string))
    await give(await kind('fixed', '250'))
    const sent = await Promise.all(made.map((id) => call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: id })))
    expect(sent.map((r) => r.statusCode)).toEqual([201, 201, 201])
    expect((await bills()).reduce((sum, b) => sum + Number(b.concessionAmount), 0)).toBe(250)
  })
})
