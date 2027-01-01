import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { enterAdminCode, scan } from './helpers'

/** Signing in with a WhatsApp number, through the real server. */
const DB = process.env.E2E_DB ?? 'edunova_e2e'
const PARENT = '9800000101'
const ADMIN = '9800000999'

function psql(sql: string) {
  return execFileSync('psql', ['-q', '-tA', '-d', DB, '-c', sql], { encoding: 'utf8' }).trim()
}

/** Only the code's hash is stored, so give the waiting one a value we know. */
function setCode(phone: string, code: string) {
  const tenant = psql(`select id from tenant where slug = 'e2e-school'`)
  const hash = createHash('sha256').update(`${tenant}:+91${phone}:${code}`).digest('hex')
  psql(`update login_code set code_hash = '${hash}' where phone = '+91${phone}' and consumed_at is null`)
}

async function askForCode(page: Page, typed: string) {
  await page.goto('/login')
  await page.getByLabel('Mobile number').fill(typed)
  await page.getByRole('button', { name: 'Send code on WhatsApp' }).click()
  await expect(page.getByLabel('6-digit code')).toBeFocused()
}

// One number may only ask every 30 seconds, so each test starts afresh.
test.beforeEach(() => void psql('delete from login_code'))

test('a parent signs in with a pasted +91 number and a code that sends itself', async ({ page }) => {
  await askForCode(page, '+91 98000 00101')
  await expect(page.getByText('+91 98000 00101')).toBeVisible()
  expect(await scan(page)).toEqual([])

  setCode(PARENT, '048213')
  await page.keyboard.type('048213')
  await expect(page).toHaveURL(/\/app/)
})

test('a wrong code clears the boxes, and a pasted code with a space works', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await askForCode(page, PARENT)
  setCode(PARENT, '048213')
  await page.keyboard.type('111111')
  await expect(page.getByRole('alert')).toContainText('wrong or has expired')
  await expect(page.getByLabel('6-digit code')).toHaveValue('')
  await expect(page.getByLabel('6-digit code')).toBeFocused()
  expect(await scan(page)).toEqual([])

  await page.evaluate(() => navigator.clipboard.writeText('048 213'))
  await page.keyboard.press('ControlOrMeta+v')
  await expect(page).toHaveURL(/\/app/)
})

test('a new code can be asked for once the countdown ends', async ({ page }) => {
  await page.clock.install()
  await askForCode(page, PARENT)
  await expect(page.getByText(/Send a new code in \d+s/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Send a new code' })).toHaveCount(0)

  psql(`update login_code set created_at = now() - interval '31 seconds'`)
  await page.clock.fastForward(31_000)
  await page.getByRole('button', { name: 'Send a new code' }).click()
  await expect(page.getByText(/Send a new code in \d+s/)).toBeVisible()
  expect(psql('select count(*) from login_code')).toBe('2')
})

test('only a full Indian mobile number can be sent', async ({ page }) => {
  await page.goto('/login')
  const send = page.getByRole('button', { name: 'Send code on WhatsApp' })
  for (const [typed, ok] of [['98000 0010', false], ['98000001011', false], ['12345 67890', false], ['098000 00101', true]] as const) {
    await page.getByLabel('Mobile number').fill(typed)
    await expect(send)[ok ? 'toBeEnabled' : 'toBeDisabled']()
  }
})

test('an administrator gives the WhatsApp code, then the app code', async ({ page }) => {
  psql(`update app_user set phone = '+91${ADMIN}' where email = 'admin@e2e.school'`)
  await askForCode(page, ADMIN)
  setCode(ADMIN, '730195')
  await page.keyboard.type('730195')
  await expect(page.getByRole('heading', { name: 'Enter your app code' })).toBeVisible()
  await expect(page.getByLabel('Authentication code')).toBeFocused()
  expect(await scan(page)).toEqual([])

  await page.getByRole('button', { name: 'Use a recovery code' }).click()
  await page.getByLabel('Recovery code').fill('AAAAA-11111')
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page.getByRole('alert')).toContainText('recovery code was not accepted')

  await page.getByRole('button', { name: 'Use my authenticator app' }).click()
  await enterAdminCode(page)
  await expect(page).toHaveURL(/\/app/)
})

test('a server still waking up does not send a signed-in person to sign in', async ({ page }) => {
  await askForCode(page, PARENT)
  setCode(PARENT, '048213')
  await page.keyboard.type('048213')
  await expect(page).toHaveURL(/\/app\/family/)

  let failures = 2
  await page.route('**/auth/me', (route) => (failures-- > 0 ? route.fulfill({ status: 502, body: 'waking' }) : route.fallback()))
  await page.reload()
  await expect(page.getByRole('button', { name: /Sign out/ })).toBeVisible()
  await expect(page).toHaveURL(/\/app\/family/)
  expect(failures).toBeLessThan(0)
})

test('public pages open even when the server is down', async ({ page }) => {
  await page.route('**/auth/me', (route) => route.fulfill({ status: 502, body: 'down' }))
  await page.goto('/privacy')
  await expect(page.getByRole('link', { name: 'contact@blackprism.in' })).toBeVisible({ timeout: 3000 })
})
