import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { generateCode } from '../api/src/auth/totp.js'
import { PASSWORD, RESET_TOKEN, dialog, excelFile, enterAdminCode, nav, openPasswordForm, pagesPrinted, scan, signIn, signOut, waitForLoaded } from './helpers'

/**
 * The six journeys from PRODUCTION-PLAN.md §Phase 4, run against a real API
 * and a real database. These replace the old `verify-mighty.mjs` click-through.
 *
 * They deliberately drive the UI the way a person does — typing into labelled
 * fields, clicking buttons by their visible name — so a change that breaks the
 * interface breaks the test, even if the API still works.
 */

test.describe('1 · Admit a student', () => {
  test('an admin adds a student who then appears on the roster', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')

    await nav(page, 'students').click()
    await expect(page).toHaveURL(/\/app\/students/)
    await waitForLoaded(page)

    await page.getByRole('button', { name: /Add student/ }).click()

    const admissionNo = `E2E-${Date.now().toString().slice(-6)}`
    await dialog(page).getByLabel('Admission number *').fill(admissionNo)
    await dialog(page).getByLabel('First name *').fill('Kabir')
    await dialog(page).getByLabel('Last name').fill('Singh')
    await dialog(page).getByRole('button', { name: 'Add student' }).click()

    // Lands on the new student's page.
    await expect(page.getByRole('heading', { name: 'Kabir Singh' })).toBeVisible()
    await expect(page.getByText(`Admission ${admissionNo}`)).toBeVisible()

    // And they are on the roster.
    await page.getByRole('link', { name: 'All students' }).click()
    await expect(page.getByRole('link', { name: 'Kabir Singh' })).toBeVisible()
  })

  test('a duplicate admission number is refused with a readable message', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/students?new=1')

    await dialog(page).getByLabel('Admission number *').fill('ADM-001')
    await dialog(page).getByLabel('First name *').fill('Clash')
    await dialog(page).getByRole('button', { name: 'Add student' }).click()

    await expect(page.getByText(/already in use/i)).toBeVisible()
  })
})

test.describe('2 · Mark attendance', () => {
  test('a teacher marks a register and it persists across a reload', async ({ page }) => {
    await signIn(page, 'teacher@e2e.school')

    await nav(page, 'attendance').click()
    await expect(page).toHaveURL(/\/app\/attendance/)
    await waitForLoaded(page)

    await expect(page.getByRole('cell', { name: /Aarav Mehta ADM-/ })).toBeVisible()

    // Present, absent, late for the three pupils.
    const rows = page.locator('.register-table tbody tr')
    await rows.nth(0).getByRole('button', { name: /^Present/ }).click()
    await rows.nth(1).getByRole('button', { name: /^Absent/ }).click()
    await rows.nth(2).getByRole('button', { name: /^Late/ }).click()

    await expect(page.getByText('3 unsaved changes')).toBeVisible()
    await page.getByRole('button', { name: /Save register/ }).click()
    await expect(page.getByText('All students marked.')).toBeVisible()

    await page.reload()
    await waitForLoaded(page)
    await expect(page.getByText('Marked by Maya Thomas').first()).toBeVisible()
  })

  test('a teacher cannot mark a future date', async ({ page }) => {
    await signIn(page, 'teacher@e2e.school')
    const tomorrow = new Date(Date.now() + (24 + 5.5) * 3_600_000).toISOString().slice(0, 10)
    await page.goto(`/app/attendance?date=${tomorrow}`)

    // The date input caps at today, so the register simply refuses the date.
    await expect(page.getByText('Cannot record attendance for this date')).toBeVisible()
  })
})

test('a detail removed from a student stays removed', async ({ page }) => {
  await signIn(page, 'admin@e2e.school')
  await page.goto('/app/students')
  await page.getByRole('link', { name: /Aarav Mehta/ }).first().click()
  const change = async (city: string) => {
    await page.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('City').fill(city)
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible()
    await page.reload()
  }
  await change('Siliguri')
  await expect(page.getByText('Siliguri')).toBeVisible()
  await change('')
  await expect(page.getByText('No address on record.')).toBeVisible()
})

test.describe('3 · Collect a fee', () => {
  test('an admin bills a class then takes a payment and gets a receipt', async ({ page, request }) => {
    await signIn(page, 'admin@e2e.school')

    // Set up the bill through the API — the UI for fee configuration is
    // covered by its own unit tests, and this journey is about collection.
    const cookies = await page.context().cookies()
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ')
    const api = process.env.E2E_API_URL ?? 'http://localhost:3210'
    const headers = { cookie: cookieHeader, 'content-type': 'application/json' }

    const head = await request.post(`${api}/fees/heads`, { headers, data: { name: `Tuition ${Date.now()}` } })
    const sections = await (await request.get(`${api}/school/sections`, { headers })).json()
    const classes = await (await request.get(`${api}/school/classes`, { headers })).json()

    const structure = await request.post(`${api}/fees/structures`, {
      headers,
      data: {
        name: `Term ${Date.now()}`,
        classLevelId: classes.data[0].id,
        dueDate: '2026-07-31',
        items: [{ feeHeadId: (await head.json()).id, amount: '10000.00' }],
      },
    })
    await request.post(`${api}/fees/assign`, {
      headers,
      data: { sectionId: sections.data[0].id, feeStructureId: (await structure.json()).id },
    })

    await page.goto('/app/fees')
    await page.getByPlaceholder(/Search by name or admission/).fill('Aarav')
    await page.getByRole('button', { name: /Aarav Mehta/ }).click()

    await expect(page.getByText('Outstanding')).toBeVisible()

    await page.getByLabel('Amount').fill('2500.50')
    await page.getByRole('button', { name: 'Record payment' }).click()

    await expect(page.getByText('Payment recorded')).toBeVisible()
    await expect(page.getByText(/Receipt RCT\//)).toBeVisible()
    // Exact decimal arithmetic, not floating point.
    await expect(page.getByText('₹7,499.50').first()).toBeVisible()

    // One copy for the parent and one for the school, on one sheet.
    await page.getByRole('link', { name: 'Print receipt' }).click()
    await expect(page.getByRole('article')).toHaveCount(2)
    await expect(page.getByRole('article', { name: 'Parent’s copy' })).toContainText('Two thousand five hundred rupees and fifty paise only')
    expect(await scan(page)).toEqual([])
    expect(await pagesPrinted(page)).toBe(1)
    await page.getByRole('checkbox', { name: /second copy for the school/ }).uncheck()
    await expect(page.getByRole('article')).toHaveCount(1)
    await page.getByRole('link', { name: 'Back to the student’s fees' }).click()
    await expect(page.getByRole('heading', { name: 'Aarav Mehta' })).toBeVisible()
  })

  test('overpayment is refused before it can be submitted', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/fees')
    await page.getByPlaceholder(/Search by name or admission/).fill('Aarav')
    await page.getByRole('button', { name: /Aarav Mehta/ }).click()

    await page.getByLabel('Amount').fill('999999')
    await expect(page.getByText(/Enter an amount up to/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Record payment' })).toBeDisabled()
  })
})

test.describe('4 · Enter marks · 5 · Publish a result', () => {
  test('an admin runs an exam from creation to published results', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')

    await nav(page, 'exams').click()
    await page.getByRole('button', { name: /New exam/ }).click()

    const examName = `Term ${Date.now().toString().slice(-5)}`
    await dialog(page).getByLabel('Name').fill(examName)
    await dialog(page).getByLabel('Class').selectOption({ index: 1 })
    await dialog(page).getByRole('button', { name: 'Create exam' }).click()

    await page.getByRole('link', { name: examName }).click()
    await expect(page.getByRole('heading', { name: examName })).toBeVisible()

    // Add a paper.
    await page.locator('.add-paper select').selectOption({ index: 1 })
    await page.getByRole('button', { name: /Add/ }).click()
    await expect(page.getByRole('cell', { name: 'Mathematics', exact: true })).toBeVisible()

    // Give it a date and a time afterwards.
    await page.getByRole('button', { name: 'Edit Mathematics' }).click()
    await page.getByLabel('Date').fill('2027-03-12')
    await page.getByLabel('Starts').fill('10:30')
    await page.getByLabel('Minutes').fill('180')
    await page.getByRole('button', { name: 'Save paper' }).click()
    await expect(page.getByRole('cell', { name: /12 Mar.*10:30 am/ })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Admit cards' })).toHaveCount(0)
    const examUrl = page.url()

    // Walk the state machine to mark entry.
    await page.goto('/app/exams')
    await page.getByRole('button', { name: 'Schedule' }).click()
    await expect(page.getByRole('button', { name: 'Open mark entry' })).toBeVisible()

    // Admit cards for the class.
    await page.goto(examUrl)
    await page.getByRole('link', { name: 'Admit cards' }).click()
    await expect(page.getByRole('article')).toHaveCount(3)
    await expect(page.getByRole('article', { name: 'Aarav Mehta' })).toContainText('10:30 am to 1:30 pm')
    expect(await scan(page)).toEqual([])
    await page.goto('/app/exams')
    await page.getByRole('button', { name: 'Open mark entry' }).click()

    await page.getByRole('link', { name: examName }).click()
    await page.getByRole('button', { name: 'Enter marks' }).click()

    const markRows = page.locator('.data-table').last().locator('tbody tr')
    // From Excel first: the sheet it gives out is empty, a wrong one is refused.
    const downloading = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Get this class in Excel' }).click()
    const sheet = await downloading
    expect(sheet.suggestedFilename()).toBe(`Marks ${examName}, Mathematics, Class 10 A.xlsx`)
    await page.getByLabel('Fill in from Excel').setInputFiles({ name: 'same.xlsx', mimeType: '', buffer: await readFile(await sheet.path()) })
    await expect(page.getByText('There are no marks in this sheet yet.')).toBeVisible()
    await page.getByLabel('Fill in from Excel').setInputFiles(excelFile('wrong', [['Marks: Other exam, Science, Class 9 B']]))
    await expect(page.getByRole('alert')).toContainText('This sheet is for Other exam, Science, Class 9 B.')
    await page.getByLabel('Fill in from Excel').setInputFiles(excelFile('mine', [['Roll No', 'Name', 'Theory', 'Practical'], ['1', 'Aarav', 61, 12], ['2', 'Diya Kapoor', 'AB', null], ['3', 'Somebody Else', 50, 10]]))
    await expect(page.getByText('Filled in 2 students below.')).toBeVisible()
    await expect(page.getByText('Roll 3 is Ishaan Verma here, not Somebody Else.')).toBeVisible()
    await expect(markRows.nth(0).locator('input[type=number]').first()).toHaveValue('61')
    await expect(markRows.nth(1).getByRole('checkbox')).toBeChecked()
    expect(await scan(page)).toEqual([])
    // Nothing is kept until it is saved, and it can still be changed by hand.
    await markRows.nth(1).getByRole('checkbox').uncheck()
    for (let i = 0; i < 3; i += 1) {
      await markRows.nth(i).locator('input[type=number]').first().fill(String(70 - i * 15))
      await markRows.nth(i).locator('input[type=number]').nth(1).fill('18')
    }
    await page.getByRole('button', { name: /Save marks/ }).click()
    // Leaving before the answer comes back would cancel the save.
    await expect(page.getByText('Marks saved.')).toBeVisible()

    // Moderate, then publish.
    await page.goto('/app/exams')
    await page.getByRole('button', { name: 'Close entry' }).click()
    await page.getByRole('button', { name: 'Publish results' }).click()
    await expect(dialog(page)).toContainText('can’t be undone')
    await dialog(page).getByRole('button', { name: 'Publish results' }).click()

    await page.getByRole('link', { name: examName }).click()
    await expect(page.getByRole('heading', { name: 'Results' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Aarav Mehta', exact: true })).toBeVisible()
    // 88/100 for the top pupil.
    await expect(page.getByText('88%')).toBeVisible()

    // Report cards: the class, then one student. Only the cards are printed.
    await page.getByRole('link', { name: 'Report cards' }).click()
    await expect(page.getByRole('article')).toHaveCount(3)
    await page.getByLabel('Student').selectOption({ label: 'Aarav Mehta' })
    const card = page.getByRole('article')
    await expect(card).toHaveCount(1)
    await expect(card).toContainText('Rank in class')
    await page.getByLabel('Show rank in class').uncheck()
    await expect(card).not.toContainText('Rank in class')
    expect(await scan(page)).toEqual([])
    await page.emulateMedia({ media: 'print' })
    await expect(page.getByRole('button', { name: /Print/ })).toBeHidden()
    await expect(card).toBeVisible()
    await page.emulateMedia({ media: null })
    await page.getByRole('link', { name: 'Back to the exam' }).click()

    // Closed: nothing invites a change, and the marks can still be read.
    await expect(page.locator('.add-paper')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Enter marks' })).toHaveCount(0)
    await page.getByRole('button', { name: 'See marks' }).click()
    await expect(page.locator('.data-table input[type=number]').first()).toBeDisabled()

    // The family prints its own copy, which leaves the rank out.
    await signOut(page)
    await signIn(page, 'parent@e2e.school')
    await page.goto('/app/family?tab=results')
    await page.getByRole('link', { name: 'Report card' }).click()
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByRole('article')).toContainText(examName)
    await expect(page.getByRole('article')).not.toContainText('Rank in class')
  })

  test('an exam can be reopened, and an empty one goes nowhere but away', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/exams')
    const name = `Reopen ${Date.now().toString().slice(-5)}`
    await page.getByRole('button', { name: /New exam/ }).click()
    await dialog(page).getByLabel('Name').fill(name)
    await dialog(page).getByLabel('Class').selectOption({ index: 1 })
    await dialog(page).getByRole('button', { name: 'Create exam' }).click()

    const row = page.locator('.exam-list li', { has: page.getByRole('link', { name }) })
    await row.getByRole('button', { name: 'Schedule' }).click()
    await row.getByRole('button', { name: 'Open mark entry' }).click()
    await expect(page.getByRole('alert')).toContainText('no papers yet')

    await row.getByRole('link', { name }).click()
    await page.locator('.add-paper select').selectOption({ index: 1 })
    await page.getByRole('button', { name: /Add/ }).click()
    await expect(page.getByRole('cell', { name: 'Mathematics', exact: true })).toBeVisible()

    // From the exam's own page this time. No marks button before entry opens.
    await expect(page.getByRole('button', { name: /marks/ })).toHaveCount(0)
    await page.getByRole('button', { name: 'Open mark entry' }).click()
    await page.getByRole('button', { name: 'Close entry' }).click()
    await expect(dialog(page)).toContainText('still missing')
    await dialog(page).getByRole('button', { name: 'Cancel' }).click()
    await page.getByRole('button', { name: 'Close entry' }).click()
    await dialog(page).getByRole('button', { name: 'Close entry' }).click()
    await page.getByRole('button', { name: 'Reopen entry' }).click()
    await expect(page.getByRole('button', { name: 'Close entry' })).toBeVisible()

    await page.getByRole('button', { name: 'Delete' }).click()
    await expect(dialog(page)).toContainText('No marks have been entered')
    await dialog(page).getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(/\/app\/exams$/)
    await expect(page.getByRole('link', { name })).toHaveCount(0)
  })

  test('marks above the paper maximum are blocked in the form', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/exams')

    // Any exam still open for entry; created by the journey above.
    const openExam = page.locator('li', { has: page.getByText('mark entry') }).first()
    if ((await openExam.count()) === 0) test.skip()

    await openExam.getByRole('link').click()
    await page.getByRole('button', { name: 'Enter marks' }).click()

    await page.locator('.data-table').last().locator('input[type=number]').first().fill('500')
    await expect(page.getByText(/above the paper maximum/)).toBeVisible()
    await expect(page.getByRole('button', { name: /Save marks/ })).toBeDisabled()
  })
})

test.describe('6 · A notice reaches its audience', () => {
  test('a teacher can write only to their own class, and manage only their own notices', async ({ page }) => {
    const office = `Office notice ${Date.now().toString().slice(-5)}`
    await signIn(page, 'admin@e2e.school')
    await nav(page, 'notices').click()
    await page.getByRole('button', { name: /New notice/ }).click()
    await dialog(page).getByLabel('Title').fill(office)
    await dialog(page).getByLabel('Message').fill('School closes at noon on Friday.')
    await dialog(page).getByRole('button', { name: 'Publish notice' }).click()
    await expect(page.getByText(office)).toBeVisible()
    await signOut(page)

    const title = `Bring atlas ${Date.now().toString().slice(-5)}`
    await signIn(page, 'teacher@e2e.school')
    await nav(page, 'notices').click()
    await page.getByRole('button', { name: /New notice/ }).click()
    await expect(dialog(page).getByLabel('Audience kind')).toHaveCount(0)
    await dialog(page).getByLabel('Title').fill(title)
    await dialog(page).getByLabel('Message').fill('We are doing maps tomorrow.')
    await dialog(page).getByLabel('Audience section').selectOption({ index: 1 })
    await dialog(page).getByRole('button', { name: 'Publish notice' }).click()

    const row = (text: string) => page.getByRole('listitem').filter({ hasText: text })
    await expect(row(title).getByRole('button', { name: 'Archive' })).toBeVisible()
    await expect(row(office)).toBeVisible()
    await expect(row(office).getByRole('button', { name: 'Archive' })).toHaveCount(0)
  })

  test('an admin publishes to teachers and only a teacher sees it', async ({ page }) => {
    const title = `Staff meeting ${Date.now().toString().slice(-5)}`

    await signIn(page, 'admin@e2e.school')
    await nav(page, 'notices').click()
    await page.getByRole('button', { name: /New notice/ }).click()

    await dialog(page).getByLabel('Title').fill(title)
    await dialog(page).getByLabel('Message').fill('Friday at 4pm in the staff room.')
    await dialog(page).getByLabel('Audience kind').selectOption('role')
    await dialog(page).getByLabel('Audience role').selectOption('teacher')
    await dialog(page).getByRole('button', { name: 'Publish notice' }).click()

    await expect(page.getByText(title)).toBeVisible()
    await signOut(page)

    await signIn(page, 'teacher@e2e.school')
    await nav(page, 'notices').click()
    await expect(page.getByText(title)).toBeVisible()
  })
})

test.describe('Session handling', () => {
  test('a deep link survives a hard reload', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/students')
    await waitForLoaded(page)

    await page.reload()
    await expect(page).toHaveURL(/\/app\/students$/)
    await expect(page.getByRole('heading', { name: 'Students' })).toBeVisible()
  })

  test('a signed-out visitor is sent to login and returned afterwards', async ({ page }) => {
    await page.goto('/app/students')
    await expect(page).toHaveURL(/\/login\?redirect=%2Fapp%2Fstudents|\/login\?redirect=\/app\/students/)

    await openPasswordForm(page)
    await page.getByLabel('Email address').fill('admin@e2e.school')
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await enterAdminCode(page)

    await expect(page).toHaveURL(/\/app\/students/)
  })

  test('wrong credentials say nothing about whether the account exists', async ({ page }) => {
    await page.goto('/login')
    await openPasswordForm(page)
    await page.getByLabel('Email address').fill('admin@e2e.school')
    await page.getByLabel('Password', { exact: true }).fill('WrongPassword123')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const knownUser = await page.getByText(/Incorrect email or password/).textContent()

    await page.getByLabel('Email address').fill('ghost@e2e.school')
    await page.getByLabel('Password', { exact: true }).fill('WrongPassword123')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    const unknownUser = await page.getByText(/Incorrect email or password/).textContent()

    expect(unknownUser).toBe(knownUser)
  })
})

/** Downloads the recovery codes on screen and returns the ones in the file. */
async function downloadCodes(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download codes' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('edunova-recovery-codes.txt')
  return readFileSync(await file.path(), 'utf8').match(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}(?=\r$)/gm) ?? []
}

test.describe('Account security', () => {
  test('an admin must turn on two-factor before anything else opens', async ({ page }) => {
    await signIn(page, 'newadmin@e2e.school')
    await expect(page).toHaveURL(/\/app\/security$/)
    await page.goto('/app/students')
    await expect(page).toHaveURL(/\/app\/security$/)
    await expect(page.getByText('Required for your role')).toBeVisible()

    await page.getByRole('button', { name: 'Set up two-factor authentication' }).click()
    const secret = await page.locator('code.secret').textContent()
    await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
    await expect(page.locator('a[href^="otpauth://totp/EduNova"]')).toHaveAttribute('href', new RegExp(`secret=${secret!.trim()}&`))
    await page.getByPlaceholder('123456').fill(generateCode(secret!.trim()))
    await page.getByRole('button', { name: 'Verify and turn on' }).click()
    await expect(page.getByText('Two-factor authentication is now on')).toBeVisible()
    const shown = await page.locator('.codes li').allTextContents()
    expect(await downloadCodes(page)).toEqual(shown)

    // Codes that were never saved can be replaced, with a code from the app.
    await page.reload()
    await page.getByRole('button', { name: 'Make new recovery codes' }).click()
    await page.getByLabel('Authentication code').fill('000000')
    await page.getByRole('button', { name: 'Make new codes' }).click()
    await expect(page.getByRole('alert')).toContainText('not valid')
    expect(await scan(page)).toEqual([])
    await page.getByLabel('Authentication code').fill(generateCode(secret!.trim()))
    await page.getByRole('button', { name: 'Make new codes' }).click()
    await expect(page.getByText('Your new recovery codes')).toBeVisible()
    const fresh = await downloadCodes(page)
    expect(fresh).toHaveLength(10)
    expect(fresh.filter((c) => shown.includes(c))).toEqual([])

    // A new phone: prove it with the old app, scan, confirm with the new one.
    await page.reload()
    await page.getByRole('button', { name: 'Change authenticator app' }).click()
    await page.getByLabel('Current authentication code').fill(generateCode(secret!.trim()))
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
    const moved = (await page.locator('code.secret').textContent())!.trim()
    expect(moved).not.toBe(secret!.trim())
    expect(await scan(page)).toEqual([])
    await page.getByLabel('Code from the app').fill(generateCode(moved))
    await page.getByRole('button', { name: 'Use this app' }).click()
    await expect(page.getByText('Your new authenticator app is ready')).toBeVisible()
    const last = await downloadCodes(page)

    // The old phone is lost: a recovery code does instead.
    await page.reload()
    await page.getByRole('button', { name: 'Change authenticator app' }).click()
    await page.getByRole('button', { name: /Use a recovery code/ }).click()
    expect(await scan(page)).toEqual([])
    await page.getByLabel(/saved recovery codes/).fill(last[0]!)
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('button', { name: 'Change authenticator app' })).toBeVisible()

    await page.goto('/app/students')
    await expect(page).toHaveURL(/\/app\/students$/)
  })

  test('signing out everywhere ends the session on another device', async ({ page, browser }) => {
    const other = await browser.newPage()
    await signIn(other, 'teacher@e2e.school')
    await signIn(page, 'teacher@e2e.school')

    await page.goto('/app/security')
    await page.getByRole('button', { name: 'Sign out everywhere' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await other.reload()
    await expect(other).toHaveURL(/\/login/)
    await other.close()
  })

  test('the link in a password-reset email sets a new password', async ({ page }) => {
    await page.goto(`/reset-password?token=${RESET_TOKEN}`)
    await expect(page).toHaveURL(/\/reset-password$/)
    await page.getByLabel('New password', { exact: true }).fill('Another-Str0ng-One')
    await page.getByLabel('Confirm new password').fill('Another-Str0ng-One')
    await page.getByRole('button', { name: 'Set password' }).click()
    await expect(page.getByRole('heading', { name: 'Password set' })).toBeVisible()

    await signIn(page, 'forgetful@e2e.school', 'Another-Str0ng-One')
  })
})

test.describe('Staff', () => {
  test('adding staff takes a mobile number, and that number becomes the login', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await page.goto('/app/staff')
    await waitForLoaded(page)

    await page.getByRole('button', { name: 'Add staff' }).click()
    await dialog(page).getByLabel('Mobile number').fill('98222 00001')
    await dialog(page).getByLabel('Employee number').fill('EMP-900')
    await dialog(page).getByLabel('First name').fill('Rupa')
    await dialog(page).getByRole('button', { name: 'Add staff' }).click()

    const row = page.getByRole('row', { name: /Rupa/ })
    await row.getByRole('button', { name: 'Create login' }).click()
    await expect(dialog(page).getByLabel('Mobile number')).toHaveValue('98222 00001')
    await dialog(page).getByRole('button', { name: 'Create login' }).click()
    await expect(dialog(page)).toContainText('+919822200001')
    await dialog(page).getByRole('button', { name: 'Done' }).click()
    await expect(row).toContainText('Has login')
  })
})

test.describe('Role dashboards', () => {
  test('a teacher goes from the dashboard straight to their own register', async ({ page }) => {
    await signIn(page, 'teacher@e2e.school')
    await expect(page.getByRole('heading', { name: 'My classes' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Fees' })).toHaveCount(0)
    await page.getByRole('link', { name: /register for Class 10 A/ }).click()
    await expect(page).toHaveURL(/\/app\/attendance\?section=/)
    await expect(page.getByRole('cell', { name: /Aarav Mehta/ }).first()).toBeVisible()
  })

  test('an accountant sees the daybook and opens a student from the dues list', async ({ page }) => {
    await signIn(page, 'accountant@e2e.school')
    await expect(page.getByRole('heading', { name: 'Daybook' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Attendance' })).toHaveCount(0)
    await page.getByRole('link', { name: /^Collect from/ }).first().click()
    await expect(page).toHaveURL(/\/app\/fees\?student=/)
    await expect(page.getByLabel('Amount')).toBeVisible()
  })

  test('the office sees reports, not data entry', async ({ page }) => {
    await signIn(page, 'admin@e2e.school')
    await expect(page.getByRole('link', { name: 'See the report' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mark attendance' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'My classes' })).toHaveCount(0)
  })
})

test.describe('Role separation', () => {
  test('a teacher is not offered fees or school setup', async ({ page }) => {
    await signIn(page, 'teacher@e2e.school')

    await expect(nav(page, 'attendance')).toBeVisible()
    await expect(nav(page, 'fees')).toHaveCount(0)
    await expect(nav(page, 'setup')).toHaveCount(0)
    await expect(nav(page, 'staff')).toHaveCount(0)
  })

  test('a teacher typing the fees URL is redirected, not shown data', async ({ page }) => {
    await signIn(page, 'teacher@e2e.school')
    await page.goto('/app/fees')

    await expect(page).toHaveURL(/\/app$/)
    await expect(page.getByText('Collect fees')).toHaveCount(0)
  })
})
