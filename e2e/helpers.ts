import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import { generateCode } from '../api/src/auth/totp.js'
import { writeWorkbook, type Cell } from '../src/lib/xlsx'

export const PASSWORD = 'E2eTestPassword99'
// Like the password: known only because this database is rebuilt on every run.
export const ADMIN_TOTP_SECRET = 'JBSWY3DPEHPK3PXP'
export const RESET_TOKEN = 'e2e-reset-token'

/** The form sends itself on the sixth digit. */
export async function enterAdminCode(page: Page) {
  await page.getByLabel('Authentication code').fill(generateCode(ADMIN_TOTP_SECRET))
}

/** WhatsApp is the default way in; tests use the email form behind it. */
export async function openPasswordForm(page: Page) {
  await page.getByRole('button', { name: 'Use email and password instead' }).click()
}

/** Signs in through the real form. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login')
  await openPasswordForm(page)
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  if (email === 'admin@e2e.school') await enterAdminCode(page)
  await expect(page).toHaveURL(/\/app/)
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: /Sign out/ }).click()
  await expect(page).toHaveURL(/\/$/)
}

/**
 * Navigation items by their stable `data-route`, not their label — several
 * labels legitimately overlap ("Students" / "Import students").
 */
export function nav(page: Page, route: string) {
  return page.locator(`[data-route="${route}"]`)
}

/** An Excel file made on the spot, for a file input. */
export const excelFile = (name: string, rows: Cell[][]) => ({
  name: `${name}.xlsx`,
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: Buffer.from(writeWorkbook({ name: 'Sheet1', rows })),
})

/** The open modal, so buttons inside it are unambiguous. */
export function dialog(page: Page) {
  return page.getByRole('dialog')
}

/** Waits for a page's data to settle rather than sleeping. */
export async function waitForLoaded(page: Page) {
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 10_000 })
}

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/** Every WCAG AA problem on the page as it stands. */
export async function scan(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze()
  return results.violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 3).map((n) => n.html.slice(0, 120)),
  }))
}

/** How many sheets of paper the page would take. */
export const pagesPrinted = async (page: Page) =>
  (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type \/Page\b/g)?.length
