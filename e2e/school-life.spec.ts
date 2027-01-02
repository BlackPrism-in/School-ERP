import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { dialog, excelFile, nav, scan, signIn, waitForLoaded } from './helpers'

/**
 * The teacher's and the parent's side of a school week, end to end: the office
 * sets the school up, the teacher works in it, and the family sees the result.
 * The tests run in order and build on each other.
 */
test.describe.configure({ mode: 'serial' })

const GATEWAY = `http://localhost:${process.env.E2E_GATEWAY_PORT ?? '3211'}`
const stamp = Date.now().toString().slice(-6)
const PERIOD = `Period ${stamp}`
const HOMEWORK = `Exercise ${stamp}`

const ymd = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
/** The Monday after today: a school day that is always still ahead. */
function nextMonday() {
  const d = new Date()
  do d.setDate(d.getDate() + 1)
  while (d.toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }) !== 'Mon')
  return ymd(d)
}
const MONDAY = nextMonday()

async function asParent(page: Page) {
  await signIn(page, 'parent@e2e.school')
  await expect(page).toHaveURL(/\/app\/family/)
  await expect(page.getByRole('heading', { name: 'Aarav Mehta' })).toBeVisible()
}

test('the office sets bell times, the phone number and a class teacher', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/setup')
  await waitForLoaded(page)

  await page.getByLabel('Period name').fill(PERIOD)
  await page.getByLabel('Period starts').fill('09:00')
  await page.getByLabel('Period ends').fill('09:45')
  await page.getByRole('button', { name: 'Add period' }).click()
  await expect(page.getByText('9:00 am to 9:45 am')).toBeVisible()

  await page.getByLabel('Office phone number').fill('0353 250 1234')
  await page.getByLabel('Address').fill('Hill Cart Road, Siliguri')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  // The grade scale: start from a ready-made one.
  await page.getByRole('button', { name: 'West Bengal board' }).click()
  await page.getByRole('button', { name: 'Save grades' }).click()
  await expect(page.getByText('Grades saved.')).toBeVisible()

  const teacher = page.getByLabel('Class teacher of Class 10 A')
  await teacher.selectOption({ label: 'Maya Thomas' })
  await page.reload()
  await waitForLoaded(page)
  await expect(teacher.locator('option:checked')).toHaveText('Maya Thomas')
  await expect(page.getByLabel('Office phone number')).toHaveValue('0353 250 1234')
  await expect(page.getByLabel('Address')).toHaveValue('Hill Cart Road, Siliguri')
  await expect(page.getByLabel('Grade 1', { exact: true })).toHaveValue('AA')
  expect(await scan(page)).toEqual([])
})

test('the office edits a teacher and gives them a subject', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/staff')
  await page.getByRole('link', { name: 'Anil Roy' }).click()
  await expect(page.getByRole('heading', { name: 'Anil Roy' })).toBeVisible()

  await page.getByRole('button', { name: 'Edit details' }).click()
  await dialog(page).getByLabel('Designation').fill('Science teacher')
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Science teacher, employee EMP-002')).toBeVisible()

  await page.getByRole('combobox', { name: 'Class', exact: true }).selectOption({ label: 'Class 10 A' })
  await page.getByRole('combobox', { name: 'Subject' }).selectOption({ label: 'Mathematics' })
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Remove Mathematics in Class 10 A' })).toBeVisible()
  expect(await scan(page)).toEqual([])

  // Someone who still has classes cannot be marked as left.
  await page.getByRole('button', { name: 'Mark as left' }).click()
  await dialog(page).getByRole('button', { name: 'Mark as left' }).click()
  await expect(dialog(page).getByRole('alert')).toContainText(/Reassign those first/)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Remove Mathematics in Class 10 A' }).click()
  await expect(page.getByText('None yet this year.')).toBeVisible()
})

test('the office fills in the timetable', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await nav(page, 'timetable').click()
  await page.getByRole('button', { name: `Monday ${PERIOD}: empty` }).click()
  await dialog(page).getByRole('combobox', { name: 'Subject' }).selectOption({ label: 'Mathematics' })
  await dialog(page).getByRole('combobox', { name: 'Teacher' }).selectOption({ label: 'Maya Thomas' })
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: `Monday ${PERIOD}: Mathematics` })).toContainText('Maya Thomas')
  expect(await scan(page)).toEqual([])
})

test('the office names a fee, makes a plan and bills a class', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/fees')
  await page.getByRole('link', { name: 'Fee setup' }).click()
  await page.getByLabel('New fee type').fill(`Lab fee ${stamp}`)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(`Lab fee ${stamp}`)).toBeVisible()

  await page.getByRole('button', { name: 'New plan' }).click()
  await dialog(page).getByLabel('Plan name').fill(`Science lab ${stamp}`)
  await dialog(page).getByRole('combobox', { name: 'For class' }).selectOption({ label: 'Class 10' })
  await dialog(page).getByLabel('Due date').fill(MONDAY)
  await dialog(page).getByLabel(`Lab fee ${stamp} (₹)`).fill('1250.50')
  await dialog(page).getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByText(`Science lab ${stamp}, ₹1,250.50`)).toBeVisible()

  await page.getByRole('button', { name: `Bill a class for Science lab ${stamp}` }).click()
  await dialog(page).getByRole('combobox', { name: 'Class', exact: true }).selectOption({ index: 1 })
  await dialog(page).getByRole('button', { name: 'Send bills' }).click()
  await expect(dialog(page).getByRole('status')).toContainText(/students billed/)
  expect(await scan(page)).toEqual([])
  await dialog(page).getByRole('button', { name: 'Done' }).click()
  // Where the money goes is not the school's to change.
  await expect(page.getByLabel(/Razorpay account/)).toHaveCount(0)
})

test('the office sets a late fine and splits a year into payments', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/fees/setup')
  await page.getByLabel('When a fee is paid late').selectOption({ label: 'A fine for each day' })
  await page.getByLabel('Fine per day (₹)').fill('10')
  await page.getByLabel('Never more than (₹)').fill('40')
  await expect(page.getByText('a fee paid 5 days late gets a fine of ₹40')).toBeVisible()
  await page.getByRole('button', { name: 'Save fine' }).click()
  await expect(page.getByRole('status')).toContainText('Saved.')

  await page.getByRole('button', { name: 'New plan' }).click()
  await dialog(page).getByLabel('Plan name').fill(`Hostel ${stamp}`)
  await dialog(page).getByLabel('Paid in').selectOption({ label: '4 payments' })
  const part = (n: number) => dialog(page).getByRole('group', { name: `Payment ${n}` })
  await part(1).getByLabel('Due date').fill('2027-04-10')
  await part(1).getByLabel(`Lab fee ${stamp} (₹)`).fill('2000')
  await dialog(page).getByRole('button', { name: 'Fill the other payments from this one' }).click()
  await expect(part(4).getByLabel('Due date')).toHaveValue('2028-01-10')
  await part(4).getByLabel(`Lab fee ${stamp} (₹)`).fill('1500.50')
  await expect(dialog(page).getByText('₹7,500.50 in all, over 4 payments.')).toBeVisible()
  expect(await scan(page)).toEqual([])
  await part(2).getByLabel('Due date').fill('2027-04-01')
  await expect(dialog(page).getByRole('alert')).toContainText('due after the one before it')
  await part(2).getByLabel('Due date').fill('2027-07-10')
  await dialog(page).getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByText(/4 payments: Payment 1 ₹2,000 by 10 Apr 2027;/)).toBeVisible()
})

test('the accountant sees who is late, waives a fine and stops reminders', async ({ page }) => {
  await signIn(page, 'accountant@e2e.school')
  await page.goto('/app/fees/dues')
  const diya = page.getByRole('row').filter({ hasText: 'Diya Kapoor' })
  // Only what comes from her one old bill: other tests bill her class too.
  await expect(diya).toContainText('with ₹50 fine')
  await expect(diya).toContainText('98000 00101')
  expect(await scan(page)).toEqual([])

  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Open in Excel' }).click()
  expect((await saved).suggestedFilename()).toMatch(/^fees-due-.*\.csv$/)

  await page.getByRole('button', { name: /^Remind \d+ famil/ }).click()
  await expect(dialog(page).getByText('No app on their phone: call them')).toBeVisible()
  await expect(dialog(page).getByText(/^Fee reminder for/)).toBeVisible()
  expect(await scan(page)).toEqual([])
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()

  await diya.getByRole('link', { name: 'Diya Kapoor' }).click()
  await expect(page.getByRole('heading', { name: 'Diya Kapoor' })).toBeVisible()
  await page.getByRole('button', { name: 'Waive the fine on INV/OLD' }).click()
  await dialog(page).getByLabel('Amount to waive (₹)').fill('20')
  await dialog(page).getByLabel('Reason').fill('Parent was in hospital')
  expect(await scan(page)).toEqual([])
  await dialog(page).getByRole('button', { name: 'Waive fine' }).click()
  await expect(page.getByText(/₹20 waived on .* by Bikash Das: Parent was in hospital/)).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'INV/OLD' })).toContainText('₹930.00')

  await page.getByLabel('Send fee reminders to this family').uncheck()
  expect(await scan(page)).toEqual([])
  await page.getByRole('link', { name: 'Who hasn’t paid' }).click()
  await expect(diya).toContainText('Reminders off')
  await expect(diya.getByRole('checkbox')).toBeDisabled()
})

test('the office adds a parent to a student', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/students')
  await page.getByRole('link', { name: 'Ishaan Verma' }).click()
  await page.getByRole('button', { name: 'Add parent' }).click()
  await dialog(page).getByLabel('Mobile number').fill('98000 00177')
  await dialog(page).getByLabel('First name').fill('Kavita')
  await dialog(page).getByRole('button', { name: 'Add parent' }).click()
  await expect(page.getByText('Mother, +919800000177')).toBeVisible()
  await expect(page.getByText('First to call')).toBeVisible()
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: 'Remove Kavita' }).click()
  await dialog(page).getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByText('Mother, +919800000177')).toHaveCount(0)
})

test('a teacher sets homework with a file', async ({ page }) => {
  await signIn(page, 'teacher@e2e.school')
  await nav(page, 'homework').click()
  await page.getByRole('button', { name: 'Set homework' }).click()
  await dialog(page).getByLabel('Due date').fill(MONDAY)
  await dialog(page).getByLabel('What to do').fill(HOMEWORK)
  await dialog(page).getByLabel('Details (optional)').fill('Questions 1 to 10.\nShow your working.')

  const file = dialog(page).getByLabel(/Photo or PDF/)
  await file.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('no') })
  await expect(dialog(page).getByRole('alert')).toContainText('notes.txt is not a JPG, PNG or PDF')
  await file.setInputFiles({ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 worksheet') })
  expect(await scan(page)).toEqual([])
  await dialog(page).getByRole('button', { name: 'Send to families' }).click()

  await expect(page.getByText(HOMEWORK)).toBeVisible()
  await expect(page.getByRole('link', { name: /worksheet\.pdf/ })).toBeVisible()
  await expect(page.getByText(/^Seen by 0 of \d+$/).first()).toBeVisible()
  expect(await scan(page)).toEqual([])
})

test('a teacher sees their week and asks for leave; the office approves it and arranges cover', async ({ page, browser }) => {
  await signIn(page, 'teacher@e2e.school')
  await nav(page, 'timetable').click()
  await expect(page.getByRole('region', { name: 'My week' })).toContainText('Class 10 A')
  await nav(page, 'leave').click()
  await page.getByLabel('First day').fill(MONDAY)
  await page.getByLabel('Reason').fill('Family wedding')
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByText('Sent to the school office.')).toBeVisible()
  await expect(page.getByText('Waiting', { exact: true })).toBeVisible()

  const office = await (await browser.newContext()).newPage()
  await signIn(office, 'admin@e2e.school')
  await nav(office, 'leave').click()
  expect(await scan(office)).toEqual([])
  await office.getByRole('button', { name: 'Approve leave for Maya Thomas' }).click()
  await dialog(office).getByRole('button', { name: 'Approve' }).click()
  // Straight on to who takes the classes.
  await expect(office).toHaveURL(new RegExp(`tab=cover&date=${MONDAY}`))
  await expect(office.getByText('Maya Thomas is away')).toBeVisible()
  // Left for later, the dashboard keeps asking.
  await nav(office, 'dashboard').click()
  const asking = office.getByRole('region', { name: 'Classes with nobody to take them' })
  await expect(asking).toContainText('Maya Thomas')
  expect(await scan(office)).toEqual([])
  await asking.getByRole('link', { name: /^Arrange cover for/ }).click()
  const cover = office.getByLabel(`Cover for Class 10 A, ${PERIOD}`)
  await cover.selectOption({ label: 'Anil Roy' })
  await expect(office.getByText('No cover')).toHaveCount(0)
  await expect(cover.locator('option:checked')).toHaveText('Anil Roy')
  await nav(office, 'dashboard').click()
  await expect(office.getByRole('heading', { name: 'Attendance' })).toBeVisible()
  await expect(asking).toHaveCount(0)
  expect(await scan(office)).toEqual([])
  await office.context().close()

  await page.reload()
  await expect(page.getByText('Approved', { exact: true })).toBeVisible()
  expect(await scan(page)).toEqual([])
})

test('leave is turned down with a reason the teacher can read', async ({ page, browser }) => {
  await signIn(page, 'teacher@e2e.school')
  await nav(page, 'leave').click()
  const later = new Date(`${MONDAY}T12:00:00+05:30`)
  later.setDate(later.getDate() + 1)
  await page.getByLabel('First day').fill(ymd(later))
  await page.getByLabel('Reason').fill('Family trip')
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByText('Sent to the school office.')).toBeVisible()

  const office = await (await browser.newContext()).newPage()
  await signIn(office, 'admin@e2e.school')
  await nav(office, 'leave').click()
  await office.getByRole('button', { name: 'Turn down leave for Maya Thomas' }).click()
  const turnDown = dialog(office).getByRole('button', { name: 'Turn down' })
  await expect(turnDown).toBeDisabled()
  await dialog(office).getByLabel(/^Why\?/).fill('Exams that day')
  expect(await scan(office)).toEqual([])
  await turnDown.click()
  await expect(office.getByText('No requests are waiting.')).toBeVisible()
  await office.context().close()

  await page.reload()
  await expect(page.getByText('Not approved')).toBeVisible()
  await expect(page.getByText('Office: Exams that day')).toBeVisible()
})

test('a teacher sends a lesson plan; the principal asks for a change, then approves it', async ({ page, browser }) => {
  await signIn(page, 'teacher@e2e.school')
  await nav(page, 'lesson-plans').click()
  // Next week, so the test also holds on a Sunday.
  await page.getByRole('button', { name: 'Week after' }).click()
  await expect(page.getByRole('group', { name: 'Week' })).toContainText('Next week')
  await page.getByRole('button', { name: /^Write a plan for Class 10 A/ }).first().click()
  await dialog(page).getByLabel('What they will learn').fill('Quadratic equations')
  await dialog(page).getByLabel(/^How you will teach it/).fill('Pages 70 to 75')
  expect(await scan(page)).toEqual([])
  await dialog(page).getByRole('button', { name: 'Send to the principal' }).click()
  await expect(page.getByText('Sent to the principal.')).toBeVisible()
  await expect(page.getByText('With the principal', { exact: true })).toBeVisible()

  const office = await (await browser.newContext()).newPage()
  await signIn(office, 'admin@e2e.school')
  await office.getByRole('region', { name: 'Lesson plans to read' }).getByRole('link', { name: 'Read it' }).click()
  await expect(office.getByText('Pages 70 to 75')).toBeVisible()
  await office.getByRole('button', { name: /^Ask for a change to Class 10 A/ }).first().click()
  await expect(dialog(office).getByRole('button', { name: 'Send back' })).toBeDisabled()
  await dialog(office).getByLabel(/^What should change/).fill('Add a short test on Friday')
  expect(await scan(office)).toEqual([])
  await dialog(office).getByRole('button', { name: 'Send back' }).click()
  await expect(office.getByText('No plans are waiting.')).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Week after' }).click()
  await expect(page.getByText('Principal: Add a short test on Friday')).toBeVisible()
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: /^Open the plan for Class 10 A/ }).click()
  await dialog(page).getByLabel(/^How you will teach it/).fill('Pages 70 to 75, test on Friday')
  await dialog(page).getByRole('button', { name: 'Send to the principal' }).click()
  await expect(page.getByText('With the principal', { exact: true })).toBeVisible()

  await office.reload()
  await expect(office.getByText('You asked before: Add a short test on Friday')).toBeVisible()
  await office.getByRole('button', { name: /^Approve Class 10 A/ }).click()
  await expect(office.getByText(/^Approved: Class 10 A/)).toBeVisible()
  await office.getByRole('button', { name: 'Week after' }).click()
  await expect(office.getByRole('region', { name: 'All classes' })).toContainText('Approved')
  expect(await scan(office)).toEqual([])
  await office.context().close()
})

test('a parent lands on their children and never sees the office pages', async ({ page }) => {
  await asParent(page)
  await expect(page.locator('[data-route]')).toHaveCount(2)
  for (const path of ['/app', '/app/students', '/app/fees', '/app/homework', '/app/timetable']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/app\/family/)
  }
  await expect(page.getByRole('link', { name: 'Call the office' })).toHaveAttribute('href', 'tel:03532501234')
  await page.getByRole('button', { name: 'Diya', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Diya Kapoor' })).toBeVisible()
})

test('a parent reads homework and says so; the teacher sees it', async ({ page, browser }) => {
  await asParent(page)
  await waitForLoaded(page)
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: 'Homework', exact: true }).click()
  await expect(page.getByText('Show your working.')).toBeVisible()
  const href = await page.getByRole('link', { name: /worksheet\.pdf/ }).getAttribute('href')
  const file = await page.request.get(href!)
  expect(file.headers()['content-type']).toBe('application/pdf')
  await page.getByRole('button', { name: `I have seen ${HOMEWORK}` }).click()
  await expect(page.getByText('Seen', { exact: true })).toBeVisible()
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: 'Timetable', exact: true }).click()
  await expect(page.getByRole('region', { name: /week/ })).toContainText('Mathematics')
  expect(await scan(page)).toEqual([])

  const teacher = await (await browser.newContext()).newPage()
  await signIn(teacher, 'teacher@e2e.school')
  await nav(teacher, 'homework').click()
  await expect(teacher.getByText(/^Seen by 1 of \d+$/)).toBeVisible()
  await teacher.context().close()
})

test('a parent pays a fee online and gets one receipt', async ({ page, browser }) => {
  await page.route('https://checkout.razorpay.com/**', async (route) =>
    route.fulfill({ contentType: 'text/javascript', body: await (await fetch(`${GATEWAY}/checkout.js`)).text() }),
  )
  await asParent(page)
  await page.getByRole('button', { name: 'Fees', exact: true }).click()
  await expect(page.getByRole('checkbox').first()).toBeVisible()
  for (const box of await page.getByRole('checkbox').all()) await box.uncheck()
  await expect(page.getByRole('button', { name: 'Choose a fee to pay' })).toBeDisabled()
  const bill = page.getByRole('listitem').filter({ hasText: `Science lab ${stamp}` })
  await bill.getByRole('checkbox').check()
  expect(await scan(page)).toEqual([])

  // Closing the window takes nothing and writes no receipt.
  await page.getByRole('button', { name: 'Pay ₹1,270.50' }).click()
  await page.getByRole('button', { name: 'Close window' }).click()
  await expect(page.getByText(/The payment was not finished/)).toBeVisible()
  expect(await scan(page)).toEqual([])

  await page.getByRole('button', { name: 'Pay ₹1,270.50' }).click()
  await page.getByRole('button', { name: 'Pay now' }).click()
  await expect(page.getByRole('status')).toContainText(/₹1,250\.50 paid\. Receipt RCT\//)
  await expect(bill.getByRole('checkbox')).toHaveCount(0)
  await expect(page.getByText(/paid online/)).toHaveCount(1)

  const counter = await (await browser.newContext()).newPage()
  await signIn(counter, 'accountant@e2e.school')
  await nav(counter, 'fees').click()
  await expect(counter.getByText('Aarav Mehta, ₹1,250.50')).toBeVisible()
  await expect(counter.getByText('Paid', { exact: true })).toBeVisible()
  expect(await scan(counter)).toEqual([])
  await counter.context().close()
})

test('the principal sees who a notice reached and sets when alerts go out', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/notices')
  const title = `Early closing ${stamp}`
  await page.getByRole('button', { name: 'New notice' }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Message').fill('School closes at noon.')
  await page.getByLabel('Audience kind').selectOption('role')
  await page.getByLabel('Audience role').selectOption('guardian')
  await page.getByRole('button', { name: 'Publish notice' }).click()
  await page.getByRole('link', { name: `Who got ${title}` }).click()
  // Nobody here has the app, so every parent is someone to ring.
  await expect(page.getByRole('heading', { name: /^\d+ (person|people) not reached$/ })).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('No app on their phone').first()).toBeVisible()
  expect(await scan(page)).toEqual([])

  await nav(page, 'alerts').click()
  await page.getByLabel('About').selectOption('notice')
  await expect(page.getByRole('heading', { name: /^\d+ (person|people) not reached$/ })).toBeVisible()
  expect(await scan(page)).toEqual([])

  await page.getByRole('link', { name: 'Alert settings' }).click()
  await page.getByLabel('Hold alerts at night').check()
  await page.getByLabel('Until').fill('06:30')
  await expect(page.getByText(/written after 9:00 pm go out at 6:30 am/)).toBeVisible()
  await page.getByLabel('Exam results').check()
  // BlackPrism pays for these, so the principal has no switch for them.
  await expect(page.getByLabel('Send WhatsApp messages for this school')).toHaveCount(0)
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Until')).toHaveValue('06:30')
  await expect(page.getByLabel('Exam results')).toBeChecked()
  expect(await scan(page)).toEqual([])
  // Other tests may run at any hour of the night.
  await page.getByLabel('Hold alerts at night').uncheck()
  await page.getByRole('button', { name: 'Save settings' }).click()
  await expect(page.getByText('Saved.')).toBeVisible()
})

test('the office marks the staff register, a teacher is away, and the teacher sees their own month', async ({ page, browser }) => {
  await signIn(page, 'admin@e2e.school')
  await nav(page, 'staff-attendance').click()
  await waitForLoaded(page)
  const maya = page.getByRole('group', { name: 'Attendance for Maya Thomas' })
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await expect(save).toBeDisabled()

  // The rest are in; Maya is late, and says when.
  await maya.getByRole('button', { name: 'Late' }).click()
  await page.getByLabel('Time Maya Thomas arrived').fill('09:40')
  await page.getByLabel('Note (they can see it), Maya Thomas').fill('Bus broke down')
  await page.getByRole('button', { name: 'Mark the rest present' }).click()
  // Looking at the month and back loses nothing.
  await page.getByRole('button', { name: 'Month sheet' }).click()
  await page.getByRole('button', { name: 'Mark a day' }).click()
  await expect(page.getByLabel('Time Maya Thomas arrived')).toHaveValue('09:40')
  await save.click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await waitForLoaded(page)
  await expect(maya.getByRole('button', { name: 'Late' })).toHaveAttribute('aria-pressed', 'true')
  expect(await scan(page)).toEqual([])

  const theirs = await (await browser.newContext()).newPage()
  await signIn(theirs, 'teacher@e2e.school')
  await nav(theirs, 'my-attendance').click()
  await expect(theirs.getByRole('heading', { name: '1 day worked' })).toBeVisible()
  await expect(theirs.getByText('Arrived 9:40 am. Bus broke down')).toBeVisible()
  expect(await scan(theirs)).toEqual([])
  await theirs.goto('/app/staff/attendance')
  await expect(theirs).toHaveURL(/\/app$/)
  await theirs.context().close()

  // Changed to absent: the month sheet and the dashboard agree.
  await maya.getByRole('button', { name: 'Absent' }).click()
  await save.click()
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.getByRole('button', { name: 'Month sheet' }).click()
  await page.getByRole('button', { name: 'Maya Thomas' }).click()
  await expect(dialog(page).getByText('Absent')).toBeVisible()
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Open in Excel' }).click()
  expect((await download).suggestedFilename()).toMatch(/^staff-attendance-\d{4}-\d{2}\.csv$/)
  await nav(page, 'dashboard').click()
  await expect(page.getByText('Absent: Maya Thomas')).toBeVisible()
})

// Last: everything above lives in the year this one leaves behind.
test('the office imports its own list from Excel, mistakes first', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/students/import')
  const file = page.getByLabel('Excel or CSV file')
  const list = (dob: string) =>
    excelFile('Class list', [
      ['Playwright High School'],
      ['Adm. No.', "Student's Name", 'D.O.B.', 'Class', 'Roll', "Father's Name", 'Mobile', 'House'],
      [`X${stamp}1`, 'Rina Pal', '15/07/2011', 'X A', `8${stamp}`, 'Tapan Pal', '98300 11111', 'Red'],
      [`X${stamp}2`, 'Mina Pal', dob, '10', `9${stamp}`, 'Tapan Pal', '9830011111', 'Blue'],
    ])

  await file.setInputFiles({ name: 'old.xls', mimeType: '', buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) })
  await expect(page.getByRole('alert')).toContainText('Save As')

  await file.setInputFiles(list('31/02/2012'))
  await expect(page.getByText('Column names were found on row 2.')).toBeVisible()
  await expect(page.getByLabel('Date of birth')).toContainText('D.O.B.')
  await page.getByRole('button', { name: 'Check 2 students' }).click()
  await expect(page.getByRole('heading', { name: '1 row to put right' })).toBeVisible()
  await expect(page.getByRole('row', { name: /^4 Date of birth There is no such date as 31\/02\/2012\.$/ })).toBeVisible()
  expect(await scan(page)).toEqual([])
  const fixing = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Get my file with the problems marked' }).click()
  expect((await fixing).suggestedFilename()).toBe('Class list to fix.xlsx')

  await file.setInputFiles(list('28/02/2012'))
  await expect(page.getByRole('heading', { name: '1 row to put right' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Check 2 students' }).click()
  await expect(page.getByRole('heading', { name: '2 students ready to import' })).toBeVisible()
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: 'Import 2 students' }).click()
  await expect(page.getByRole('heading', { name: '2 students imported' })).toBeVisible()
  await page.getByRole('link', { name: 'See the students' }).click()
  await expect(page.getByText('Rina Pal')).toBeVisible()
})

test('the office gives a student a photo, a bonafide and a transfer certificate, and takes it back', async ({ page }) => {
  /** How many sheets of paper the page would take. */
  const sheets = async () => (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type \/Page\b/g)?.length
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/setup')
  await page.getByLabel('Board', { exact: true }).fill('WBBSE')
  await page.getByLabel('UDISE code').fill('19010100101')
  await page.locator('form', { has: page.getByLabel('UDISE code') }).getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('form', { has: page.getByLabel('UDISE code') }).getByRole('button', { name: 'Save' })).toBeDisabled()

  await nav(page, 'students').click()
  await page.getByPlaceholder(/^Search by name/).fill('Rina')
  await page.getByRole('link', { name: 'Rina Pal' }).click()
  await expect(page.getByRole('heading', { name: 'Rina Pal' })).toBeVisible()
  const student = page.url()
  await page.getByLabel('Photo of Rina Pal').setInputFiles({ name: 'rina.png', mimeType: 'image/png', buffer: await page.screenshot() })
  const photo = page.getByRole('img', { name: 'Photo of Rina Pal' })
  await expect(photo).toBeVisible()
  expect(await photo.evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([400, 500])
  expect(await scan(page)).toEqual([])

  await page.getByRole('link', { name: 'ID card' }).click()
  await expect(page.getByRole('article', { name: 'Rina Pal' })).toContainText('Tapan Pal')
  await expect(page.getByRole('img', { name: 'Photo of Rina Pal' })).toBeVisible()
  expect(await scan(page)).toEqual([])
  expect(await sheets()).toBe(1)
  await page.getByRole('link', { name: 'Back to the student' }).click()

  await page.getByRole('link', { name: 'Bonafide' }).click()
  await expect(page.getByLabel('Father’s name')).toHaveValue('Tapan Pal')
  await page.getByLabel('What is it for?').fill('Opening a bank account')
  await page.getByRole('button', { name: 'Issue certificate' }).click()
  await dialog(page).getByRole('button', { name: 'Issue', exact: true }).click()
  await expect(page.getByRole('article')).toContainText('UDISE code 19010100101')
  await expect(page.getByRole('article')).toContainText('Fifteenth July two thousand eleven')
  await expect(page.getByRole('article')).toContainText('Opening a bank account')
  expect(await scan(page)).toEqual([])
  expect(await sheets()).toBe(1)

  // From the register this time.
  await page.getByRole('link', { name: 'All certificates' }).click()
  await expect(page.getByRole('heading', { name: 'Certificates and ID cards' })).toBeVisible()
  await expect(page.getByText('Rina Pal', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New certificate' }).click()
  await dialog(page).getByLabel('Student').fill('Rina')
  await dialog(page).getByRole('link', { name: 'Transfer' }).click()
  const issue = page.getByRole('button', { name: 'Issue certificate' })
  await expect(issue).toBeDisabled()
  await page.getByLabel('Reason for leaving').fill('The family is moving')
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('Heading', { exact: true }).fill('Games played')
  await page.getByLabel('Detail', { exact: true }).fill('Football')
  await page.getByRole('button', { name: 'Add a line' }).click()
  await page.getByLabel('Heading', { exact: true }).nth(1).fill('Cadet corps')
  await page.getByLabel('Detail', { exact: true }).nth(1).fill('Junior division, with a longer note that runs on to a second line of the page')
  expect(await scan(page)).toEqual([])
  await issue.click()
  await expect(dialog(page)).toContainText('Rina Pal leaves the school’s roll')
  await dialog(page).getByRole('button', { name: 'Issue', exact: true }).click()
  const paper = page.getByRole('article')
  await expect(paper.getByRole('row', { name: 'Games played Football' })).toBeVisible()
  await expect(paper.getByRole('row', { name: 'Remarks —' })).toBeVisible()
  await page.getByLabel(/second copy/).check()
  await expect(paper.getByText('Duplicate')).toBeVisible()
  expect(await scan(page)).toEqual([])
  await page.emulateMedia({ media: 'print' })
  await expect(paper.getByRole('heading', { name: 'Playwright High School' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel certificate' })).toBeHidden()
  await page.emulateMedia({ media: null })
  expect(await sheets()).toBe(1)

  await page.goto(student)
  await expect(page.getByRole('heading', { name: 'Rina Pal' })).toBeVisible()
  await expect(page.getByText('transferred', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Transfer certificate' })).toHaveCount(0)
  await page.getByRole('link', { name: /^Open TC/ }).click()
  await page.getByRole('button', { name: 'Cancel certificate' }).click()
  await dialog(page).getByLabel('Why?').fill('They are staying')
  await dialog(page).getByRole('button', { name: 'Cancel certificate' }).click()
  await expect(page.getByText('Cancelled: They are staying')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cancel certificate' })).toHaveCount(0)
  await page.goto(student)
  await expect(page.getByRole('link', { name: 'Transfer certificate' })).toBeVisible()
})

test('the office fills the gaps in the government records, in Excel and by hand', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await nav(page, 'government').click()
  await expect(page.getByRole('heading', { name: 'Government records' })).toBeVisible()

  // The sheet sent straight back must change nothing.
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Get the sheet' }).click()
  const sheet = await saved
  expect(sheet.suggestedFilename()).toBe('Government records.xlsx')
  const file = page.getByLabel('Filled-in sheet')
  await file.setInputFiles({ name: 'back.xlsx', mimeType: 'application/octet-stream', buffer: await readFile(await sheet.path()) })
  await expect(page.getByText('This file has nothing new.')).toBeVisible()

  await page.getByRole('link', { name: /^Open Class 10 A$/ }).click()
  const aarav = page.getByRole('listitem').filter({ hasText: 'Aarav Mehta' })
  await expect(aarav).toContainText('Missing:')
  const number = (await aarav.locator('small').first().innerText()).split(',')[0]!
  expect(await scan(page)).toEqual([])
  await page.getByRole('link', { name: 'Government records' }).first().click()

  const filled = (pen: string) => excelFile('Filled', [
    ['Admission number (4.2.1)', 'PEN', 'Mother tongue (4.1.12)', 'Social category (4.1.13)', 'PIN code (4.1.9 b)'],
    [number, pen, '4-Hindi', 'General', '734001'],
  ])
  await file.setInputFiles(filled('123'))
  await expect(page.getByRole('row', { name: '2 PEN A PEN has 11 digits.' })).toBeVisible()
  expect(await scan(page)).toEqual([])
  await file.setInputFiles(filled('10020030040'))
  await expect(page.getByRole('heading', { name: '4 new answers for 1 student' })).toBeVisible()
  await page.getByRole('button', { name: 'Save 4 answers' }).click()
  await expect(page.getByText('4 answers saved for 1 student.')).toBeVisible()

  await page.getByRole('link', { name: /^Open Class 10 A$/ }).click()
  await expect(aarav).toContainText('PEN 10020030040')
  await aarav.getByRole('button', { name: 'Fill in Aarav Mehta' }).click()
  const form = dialog(page)
  await expect(form.getByLabel('Mother tongue')).toHaveValue('4-Hindi')
  await expect(form.getByLabel('Type of impairment')).toHaveCount(0)
  await form.getByLabel('Child with special needs (CWSN)').selectOption('Yes')
  await form.getByLabel('Type of impairment').selectOption('Low vision')
  await form.getByLabel('APAAR ID', { exact: false }).first().fill('12')
  expect(await scan(page)).toEqual([])
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form.getByText('An APAAR ID has 12 digits.')).toBeVisible()
  await form.getByLabel('APAAR ID', { exact: false }).first().fill('1111 2222 3333')
  await form.getByRole('button', { name: 'Save' }).click()
  await expect(form).toHaveCount(0)
  await aarav.getByRole('button', { name: /Aarav Mehta/ }).click()
  await expect(form.getByLabel('APAAR ID', { exact: false }).first()).toHaveValue('111122223333')
  await form.getByRole('button', { name: 'Cancel' }).click()

  const cbse = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CBSE list' }).click()
  expect((await cbse).suggestedFilename()).toBe('CBSE list Class 10 A.xlsx')
})

test('the principal sees who changed what, and what it was before', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await nav(page, 'history').click()
  await expect(page.getByRole('heading', { name: 'Change history' })).toBeVisible()
  const today = page.getByRole('region', { name: 'Today' })
  const latest = today.getByRole('listitem').filter({ hasText: 'Aarav Mehta' }).first()
  await expect(latest).toContainText('Student changed')
  await expect(latest).toContainText('Olivia Martin, Principal')
  await latest.getByRole('button', { name: /^Show details/ }).click()
  await expect(latest).toContainText('111122223333')
  // Said to have changed, never shown.
  await expect(latest).toContainText('Private, so not shown here')
  await expect(latest).not.toContainText('Low vision')
  expect(await scan(page)).toEqual([])

  await page.getByLabel('What').selectOption('Attendance and leave')
  await expect(today.getByText(/attendance marks? made/i).first()).toBeVisible()
  await expect(today.getByText('Student changed')).toHaveCount(0)
  await page.getByLabel('What').selectOption('Sign-ins')
  await expect(today.getByText('Signed in').first()).toBeVisible()
  await page.getByLabel('Day', { exact: true }).fill('2026-04-02')
  await expect(page.getByText('Nothing was changed here on this day.')).toBeVisible()
  await page.getByRole('button', { name: 'Show everything' }).click()
  await expect(latest).toBeVisible()

  // One child's own history, from their page.
  await page.goto('/app/students')
  await page.getByRole('link', { name: /Aarav Mehta/ }).first().click()
  await page.getByRole('link', { name: 'History', exact: true }).click()
  await expect(page.getByText('Every change to Aarav Mehta’s records.')).toBeVisible()
  await expect(page.getByText('Diya Kapoor')).toHaveCount(0)
})

test('the office adds next year, moves a class up and switches over', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/setup')
  await page.getByRole('link', { name: 'School year' }).click()
  await page.getByRole('button', { name: 'Add next year' }).click()
  await expect(dialog(page).getByLabel('Name')).toHaveValue('2027-28')
  await dialog(page).getByRole('button', { name: 'Add year' }).click()

  await page.getByRole('combobox', { name: 'From 2026-27' }).selectOption({ index: 1 })
  await page.getByRole('combobox', { name: 'Into 2027-28' }).selectOption({ label: 'Class 10 A' })
  await page.getByRole('checkbox', { name: /Ishaan Verma/ }).check()
  expect(await scan(page)).toEqual([])
  await page.getByRole('button', { name: /^Move \d+ students to Class 10 A$/ }).click()
  await expect(page.getByRole('status')).toContainText('1 held back')

  await page.getByRole('button', { name: 'Switch to 2027-28' }).click()
  await dialog(page).getByRole('button', { name: 'Switch to 2027-28' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: '2027-28' })).toContainText('Current year')

  await page.goto('/app/government')
  await page.getByRole('combobox', { name: 'School year' }).selectOption({ label: '2026-27' })
  const list = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Get the list' }).click()
  expect((await list).suggestedFilename()).toBe('Results and attendance 2026-27.xlsx')
})
