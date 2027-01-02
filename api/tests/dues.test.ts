import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { createGuardian, createStudentWithEnrolment, createUser, login, makeApp, resetSchool, schoolDay, type Fixture } from './helpers.js'

/** What is owed: instalments, late fines, waivers, last year's dues, reminders. */
let app: FastifyInstance
let fixture: Fixture
let admin: string, bursar: string, teacher: string, parent: string
let tuition: string, bus: string
let kid: { studentId: string; enrolmentId: string }
let kidName: string
let n = 0

const call = (method: 'GET' | 'POST' | 'PUT', url: string, cookie: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) })
const ledger = async (studentId = kid.studentId) => (await call('GET', `/fees/student/${studentId}`, bursar)).json()
const collect = (amount: string, over: object = {}) =>
  call('POST', '/fees/collect', bursar, { studentId: kid.studentId, amount, method: 'cash', ...over })
const rule = (payload: object) => call('PUT', '/fees/fine-rule', admin, payload)
const PER_DAY = { type: 'per_day', amount: '10', max: '100' }

/** A bill due `dueIn` days from today, sent 60 days ago, carrying whatever fine terms are given. */
async function bill(dueIn: number, terms: { type?: string; value?: number; max?: number; grace?: number } = {}, amount = 1000, enrolmentId = kid.enrolmentId) {
  const [u] = await db()<{ id: string }[]>`select id from app_user limit 1`
  const [i] = await db()<{ id: string }[]>`
    insert into invoice (tenant_id, session_id, enrolment_id, invoice_no, issue_date, due_date, gross_amount, created_by,
                         fine_type, fine_value, fine_max, fine_grace_days)
    select ${fixture.tenantId}, e.session_id, e.id, ${`T-${n++}`}, ${schoolDay(-60)}, ${schoolDay(dueIn)}, ${amount}, ${u!.id},
           ${terms.type ?? null}, ${terms.value ?? null}, ${terms.max ?? null}, ${terms.type ? (terms.grace ?? 0) : null}
      from enrolment e where e.id = ${enrolmentId}
    returning id`
  return i!.id
}
const perDay = { type: 'per_day', value: 10, max: 100 }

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
  kidName = `Kid${n}`
  kid = await createStudentWithEnrolment({ fixture, admissionNo: `D-${n}`, firstName: kidName, sectionId: fixture.sectionA })
})
afterAll(async () => {
  await app.close()
  await closeDb()
})

describe('instalments', () => {
  const plan = (name: string, over: object = {}) => ({
    name,
    instalments: [
      { name: 'Term 1', dueDate: schoolDay(10), items: [{ feeHeadId: tuition, amount: '5000' }, { feeHeadId: bus, amount: '750.50' }] },
      { name: 'Term 2', dueDate: schoolDay(100), items: [{ feeHeadId: tuition, amount: '4000' }] },
    ],
    ...over,
  })

  it('bill each payment with its own amount and due date, once', async () => {
    const made = await call('POST', '/fees/structures', admin, plan('Year fees'))
    expect(made.statusCode).toBe(201)
    const assign = () => call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: made.json().id })
    expect((await assign()).json()).toEqual({ created: 1, skipped: 0 })
    expect((await assign()).json().created).toBe(0)

    const { invoices, totals } = await ledger()
    expect(invoices.map((i: Record<string, string>) => [i.title, i.dueDate, i.netAmount])).toEqual([
      ['Year fees, Term 1', schoolDay(10), '5750.50'],
      ['Year fees, Term 2', schoolDay(100), '4000.00'],
    ])
    expect(new Set(invoices.map((i: Record<string, string>) => i.invoiceNo)).size).toBe(2)
    expect(totals.outstanding).toBe('9750.50')

    const [listed] = (await call('GET', '/fees/structures', bursar)).json().data.filter((p: { name: string }) => p.name === 'Year fees')
    expect(listed.totalAmount).toBe('9750.50')
    expect(listed.items).toEqual([{ name: 'Tuition', amount: '9000.00' }, { name: 'Bus', amount: '750.50' }])
    expect(listed.instalments).toEqual([
      { name: 'Term 1', dueDate: schoolDay(10), amount: '5750.50', items: [{ feeHeadId: tuition, amount: '5000.00' }, { feeHeadId: bus, amount: '750.50' }] },
      { name: 'Term 2', dueDate: schoolDay(100), amount: '4000.00', items: [{ feeHeadId: tuition, amount: '4000.00' }] },
    ])
  })

  it('take a fixed concession off the year once, and a percentage off every payment', async () => {
    const other = await createStudentWithEnrolment({ fixture, admissionNo: `P-${n}`, firstName: 'Percent', sectionId: fixture.sectionA })
    const give = async (enrolmentId: string, type: string, value: number) => {
      const [c] = await db()<{ id: string }[]>`insert into concession (tenant_id, name, discount_type, value) values (${fixture.tenantId}, ${type}, ${type}, ${value}) returning id`
      await db()`insert into student_concession (tenant_id, enrolment_id, concession_id, fee_head_id, approved_by)
                 values (${fixture.tenantId}, ${enrolmentId}, ${c!.id}, ${tuition}, (select id from app_user limit 1))`
    }
    await give(kid.enrolmentId, 'fixed', 6000)
    await give(other.enrolmentId, 'percent', 10)
    const id = (await call('POST', '/fees/structures', admin, plan('With concession'))).json().id
    await call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: id })
    const off = async (studentId: string) => (await ledger(studentId)).invoices.map((i: Record<string, string>) => i.concessionAmount)
    expect(await off(kid.studentId)).toEqual(['5000.00', '1000.00'])
    expect(await off(other.studentId)).toEqual(['500.00', '400.00'])
  })

  it('must come in order, with no fee twice in one payment', async () => {
    const [one, two] = plan('x').instalments
    expect((await call('POST', '/fees/structures', admin, plan('Backwards', { instalments: [two, one] }))).statusCode).toBe(400)
    expect((await call('POST', '/fees/structures', admin, plan('Twice', { instalments: [{ ...one, items: [one!.items[0], one!.items[0]] }] }))).statusCode).toBe(400)
    await call('POST', '/fees/structures', admin, plan('Same name'))
    expect((await call('POST', '/fees/structures', admin, plan('Same name'))).statusCode).toBe(409)
  })
})

describe('late fine', () => {
  const fineOf = async () => (await ledger()).invoices[0]

  it('grows by the day, after the days of grace, up to the most', async () => {
    await bill(-4, perDay)
    expect(await fineOf()).toMatchObject({ fineAmount: '40.00', netAmount: '1040.00', balanceAmount: '1040.00', fineGrowing: true, late: true })
    await db()`update invoice set fine_grace_days = 3 where enrolment_id = ${kid.enrolmentId}`
    expect((await fineOf()).fineAmount).toBe('10.00')
    await db()`update invoice set fine_grace_days = 4 where enrolment_id = ${kid.enrolmentId}`
    expect((await fineOf()).fineAmount).toBe('0.00')
    await db()`update invoice set fine_grace_days = 0, due_date = ${schoolDay(-50)} where enrolment_id = ${kid.enrolmentId}`
    expect(await fineOf()).toMatchObject({ fineAmount: '100.00', fineGrowing: false })
  })

  it('is not charged on the due date, nor before the bill was sent', async () => {
    await bill(0, perDay)
    expect((await fineOf()).fineAmount).toBe('0.00')
    await db()`update invoice set due_date = ${schoolDay(-30)}, issue_date = ${schoolDay(-2)} where enrolment_id = ${kid.enrolmentId}`
    expect((await fineOf()).fineAmount).toBe('20.00')
  })

  it('stops the day the fee itself is paid, and the rest is still owed', async () => {
    await bill(-10, perDay)
    // Paid six days ago and entered now: four days late, not ten.
    expect((await collect('1000', { paidOn: schoolDay(-6) })).statusCode).toBe(201)
    expect(await fineOf()).toMatchObject({ fineAmount: '40.00', balanceAmount: '40.00', status: 'partly_paid', fineGrowing: false })
    expect((await collect('40.01')).json().error.code).toBe('overpayment')
    expect((await collect('40')).statusCode).toBe(201)
    expect(await fineOf()).toMatchObject({ balanceAmount: '0.00', status: 'paid' })
  })

  it('keeps growing on a part payment', async () => {
    await bill(-5, perDay)
    await collect('400', { paidOn: schoolDay(-3) })
    expect(await fineOf()).toMatchObject({ fineAmount: '50.00', balanceAmount: '650.00', status: 'partly_paid' })
  })

  it('comes back when a cheque bounces', async () => {
    await bill(-5, perDay)
    const { paymentId } = (await collect('1000', { method: 'cheque', paidOn: schoolDay(-5) })).json()
    expect(await fineOf()).toMatchObject({ fineAmount: '0.00', status: 'paid' })
    await call('POST', `/fees/payments/${paymentId}/reverse`, admin, { reason: 'Cheque bounced' })
    expect(await fineOf()).toMatchObject({ fineAmount: '50.00', balanceAmount: '1050.00', status: 'issued' })
  })

  it('leaves a bill with nothing to pay alone', async () => {
    await bill(-5, perDay, 0)
    expect((await fineOf()).fineAmount).toBe('0.00')
  })

  it('rule reaches bills not yet late, and late ones only when asked', async () => {
    const late = await bill(-5)
    const next = await bill(5)
    const paid = await bill(-5)
    const terms = async (id: string) => (await db()`select fine_type, fine_value::text, fine_max::text from invoice where id = ${id}`)[0]
    await db()`update invoice set status = 'paid' where id = ${paid}`

    expect((await rule(PER_DAY)).statusCode).toBe(200)
    expect((await call('GET', '/fees/fine-rule', bursar)).json()).toEqual({ rule: { type: 'per_day', amount: '10.00', max: '100.00', graceDays: 0 } })
    expect((await terms(next))!.fine_type).toBe('per_day')
    expect((await terms(late))!.fine_type).toBeNull()

    await rule({ type: 'fixed', amount: '75.50', includeLate: true })
    expect(await terms(late)).toEqual({ fine_type: 'fixed', fine_value: '75.50', fine_max: null })
    expect((await terms(paid))!.fine_type).toBeNull()

    // A new bill carries the rule of the day.
    const id = (await call('POST', '/fees/structures', admin, { name: `Rule ${n}`, dueDate: schoolDay(3), items: [{ feeHeadId: bus, amount: '10' }] })).json().id
    await call('POST', '/fees/assign', admin, { sectionId: fixture.sectionA, feeStructureId: id })
    expect(await db()`select distinct fine_type, fine_value::text from invoice i join fee_instalment fi on fi.id = i.fee_instalment_id where fi.fee_structure_id = ${id}`)
      .toEqual([{ fine_type: 'fixed', fine_value: '75.50' }])

    await rule({ type: 'none' })
    expect((await call('GET', '/fees/fine-rule', bursar)).json()).toEqual({ rule: null })
  })

  it('dropped after the fee was paid settles the bill, and a fine already paid stays', async () => {
    const a = await bill(-5, perDay)
    await collect('1000')
    await rule({ type: 'none', includeLate: true })
    expect(await fineOf()).toMatchObject({ id: a, balanceAmount: '0.00', status: 'paid' })

    await bill(-5, perDay)
    await collect('1020', { paidOn: schoolDay() })
    await rule({ type: 'none', includeLate: true })
    const second = (await ledger()).invoices.find((i: { id: string }) => i.id !== a)
    expect(second).toMatchObject({ fineAmount: '20.00', balanceAmount: '0.00', status: 'paid' })
  })

  it('needs a sensible rule, set by someone who may', async () => {
    expect((await rule({ type: 'per_day', amount: '10' })).statusCode).toBe(400)
    expect((await rule({ type: 'per_day', amount: '10', max: '5' })).json().error.code).toBe('fine_max_too_small')
    expect((await rule({ type: 'fixed', amount: '0' })).statusCode).toBe(400)
    expect((await call('PUT', '/fees/fine-rule', teacher, { type: 'none' })).statusCode).toBe(403)
  })
})

describe('waiving a fine', () => {
  const waive = (id: string, payload: object, cookie = bursar) => call('POST', `/fees/invoices/${id}/waive-fine`, cookie, payload)

  it('takes a reason, and keeps it with the name', async () => {
    const id = await bill(-5, perDay)
    expect((await waive(id, {})).statusCode).toBe(400)
    expect((await waive(id, { reason: 'Hospital stay' }, teacher)).statusCode).toBe(403)
    expect((await waive(id, { reason: 'Too much', amount: '50.01' })).json().error.code).toBe('waiver_too_large')
    expect((await waive(id, { reason: 'Hospital stay', amount: '30' })).json()).toEqual({ waived: '30.00' })
    const [i] = (await ledger()).invoices
    expect(i).toMatchObject({ fineAmount: '20.00', waivedAmount: '30.00', balanceAmount: '1020.00' })
    expect(i.waivers).toEqual([{ amount: '30.00', reason: 'Hospital stay', on: schoolDay(), by: expect.any(String), stopsFine: false }])
    expect(await db()`select 1 from audit_log where entity_type = 'fine_waiver'`).not.toHaveLength(0)
  })

  it('of the whole fine settles a bill whose fee is paid, and cannot be done twice', async () => {
    const id = await bill(-5, perDay)
    await collect('1000')
    await waive(id, { reason: 'First time late' })
    expect((await ledger()).invoices[0]).toMatchObject({ balanceAmount: '0.00', status: 'paid' })
    expect((await waive(id, { reason: 'Again' })).json().error.code).toBe('no_fine')
  })

  it('can also stop the fine from growing', async () => {
    const id = await bill(-5, perDay)
    await waive(id, { reason: 'Will pay Friday', stopFine: true })
    expect((await ledger()).invoices[0]).toMatchObject({ fineAmount: '0.00', fineGrowing: false })
    // Two days on, as the database would see it.
    await db()`update invoice set due_date = due_date - 2 where id = ${id}`
    await db()`update fine_waiver set waived_on = waived_on - 2 where invoice_id = ${id}`
    expect((await ledger()).invoices[0].fineAmount).toBe('0.00')
    await db()`update fine_waiver set stops_fine = false where invoice_id = ${id}`
    expect((await ledger()).invoices[0].fineAmount).toBe('20.00')
  })
})

describe('a new school year', () => {
  it('keeps last year’s dues payable, visible to the parent, and its numbers unique', async () => {
    await createGuardian({ tenantId: fixture.tenantId, email: `p${n}@test.school`, studentIds: [kid.studentId] })
    parent = await login(app, `p${n}@test.school`)
    const old = await bill(-20, {}, 700)
    const first = (await collect('100')).json().receiptNo as string

    const [next] = await db()<{ id: string }[]>`
      insert into academic_session (tenant_id, name, start_date, end_date)
      values (${fixture.tenantId}, 'Next year', (select max(end_date) + 1 from academic_session), (select max(end_date) + 300 from academic_session)) returning id`
    const [before] = await db()<{ id: string; name: string }[]>`select id, name from academic_session where is_current`
    await db()`update academic_session set is_current = false where id = ${before!.id}`
    await db()`update academic_session set is_current = true where id = ${next!.id}`
    try {
      const [moved] = await db()<{ id: string }[]>`
        insert into enrolment (tenant_id, student_id, session_id, branch_id, class_level_id, section_id)
        select tenant_id, student_id, ${next!.id}, branch_id, class_level_id, section_id from enrolment where id = ${kid.enrolmentId} returning id`
      await db()`update enrolment set status = 'promoted', promoted_to_id = ${moved!.id} where id = ${kid.enrolmentId}`
      const fresh = await bill(10, {}, 500, moved!.id)

      const seen = (await call('GET', `/parent/children/${kid.studentId}/fees`, parent)).json()
      expect(seen.dueNow.map((b: { invoiceId: string; balance: number }) => [b.invoiceId, b.balance])).toEqual([[old, 600], [fresh, 500]])
      expect(seen.receipts).toHaveLength(1)
      const today = (await call('GET', `/parent/children/${kid.studentId}/today`, parent)).json()
      expect(today.totalDue).toBe(1100)

      const mine = (await call('GET', '/fees/outstanding', bursar)).json().data.filter((d: { studentId: string }) => d.studentId === kid.studentId)
      expect(mine).toHaveLength(1)
      expect(mine[0]).toMatchObject({ outstanding: '1100.00', lateAmount: '600.00', overdue: true, daysLate: 20 })

      // One payment clears last year first, then starts on this year.
      const paid = await collect('800')
      expect(paid.json().allocations).toEqual([{ invoiceId: old, amount: '600.00' }, { invoiceId: fresh, amount: '200.00' }])
      expect(paid.json().receiptNo).toBe('RCT/Next year/00001')
      expect(first).toMatch(new RegExp(`^RCT/${before!.name}/\\d{5}$`))

      // Undoing it puts both years back.
      await call('POST', `/fees/payments/${paid.json().paymentId}/reverse`, admin, { reason: 'Wrong child' })
      const { invoices, totals } = await ledger()
      expect(invoices.map((i: { status: string }) => i.status)).toEqual(['partly_paid', 'issued'])
      expect(totals.outstanding).toBe('1100.00')
    } finally {
      await db()`update academic_session set is_current = false where id = ${next!.id}`
      await db()`update academic_session set is_current = true where id = ${before!.id}`
    }
  })
})

describe('reminders', () => {
  const remind = (payload?: object, path = '/fees/remind') => call('POST', path, bursar, payload)
  const phoneFor = async (email: string) => {
    await db()`insert into device (tenant_id, user_id, session_id, token, platform)
      select u.tenant_id, u.id, s.id, ${`token-${email}`}, 'android' from app_user u join user_session s on s.user_id = u.id where u.email = ${email} limit 1`
  }

  it('show who would get one before anything is sent, then what became of it', async () => {
    const other = await createStudentWithEnrolment({ fixture, admissionNo: `N-${n}`, firstName: 'Nophone', sectionId: fixture.sectionA })
    const quiet = await createStudentWithEnrolment({ fixture, admissionNo: `Q-${n}`, firstName: 'Quiet', sectionId: fixture.sectionA })
    await createGuardian({ tenantId: fixture.tenantId, email: `r${n}@test.school`, studentIds: [kid.studentId] })
    await login(app, `r${n}@test.school`)
    await phoneFor(`r${n}@test.school`)
    for (const s of [kid, other, quiet]) await bill(-3, {}, 300, s.enrolmentId)
    expect((await call('PUT', `/fees/student/${quiet.studentId}/reminders`, bursar, { on: false })).statusCode).toBe(200)

    const studentIds = [kid.studentId, other.studentId, quiet.studentId]
    const before = await db()`select count(*) as n from alert`
    const preview = (await remind({ studentIds }, '/fees/remind/preview')).json()
    expect(preview).toMatchObject({ students: 3, ready: [kidName], noPhone: ['Nophone'], off: ['Quiet'], remindedToday: [] })
    expect(preview.message.title).toBe(`Fee reminder for ${kidName}`)
    expect(await db()`select count(*) as n from alert`).toEqual(before)

    expect((await remind({ studentIds })).json()).toMatchObject({ students: 2 })
    expect(await db()`select 1 from alert where params ->> 'studentId' = ${quiet.studentId}`).toHaveLength(0)
    const row = async () => (await call('GET', '/fees/outstanding', bursar)).json().data.find((d: { studentId: string }) => d.studentId === kid.studentId)
    expect(await row()).toMatchObject({ remindedOn: schoolDay(), outstanding: '300.00' })
    await db()`update alert set outcome = null where params ->> 'studentId' = ${kid.studentId}`
    expect((await row()).reminderResult).toBe('waiting')
    await db()`update alert set outcome = 'no_device' where params ->> 'studentId' = ${kid.studentId}`
    expect((await row()).reminderResult).toBe('no_phone')
    await db()`update alert set outcome = 'sent' where params ->> 'studentId' = ${kid.studentId}`
    expect((await row()).reminderResult).toBe('sent')
    expect((await remind({ studentIds: [kid.studentId] }, '/fees/remind/preview')).json().remindedToday).toEqual([kidName])
    expect((await remind({ studentIds: [kid.studentId] })).json().alerted).toBe(0)
  })

  it('are for the office only, as is the list', async () => {
    expect((await call('POST', '/fees/remind/preview', teacher)).statusCode).toBe(403)
    expect((await call('GET', '/fees/outstanding', teacher)).statusCode).toBe(403)
    expect((await call('PUT', `/fees/student/${kid.studentId}/reminders`, teacher, { on: false })).statusCode).toBe(403)
  })
})
