import { readFileSync } from 'node:fs'
import { hashRecoveryCode } from '../src/auth/totp.js'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { capturedCodes, clearCapturedCodes } from '../src/lib/whatsapp.js'
import { createUser, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture

const TEACHER_PHONE = '+919800000001'
const PARENT_PHONE = '+919800000002'

beforeAll(async () => {
  fixture = await resetSchool()
  const teacherId = await createUser({ tenantId: fixture.tenantId, email: 'otp-teacher@test.school', role: 'teacher' })
  await db()`update app_user set phone = ${TEACHER_PHONE} where id = ${teacherId}`
  // A parent saved the way an office types it, before normalisation existed.
  await db()`
    insert into guardian (tenant_id, first_name, last_name, phone)
    values (${fixture.tenantId}, 'Priya', 'Sharma', '98000 00002')
  `
  app = await makeApp()
})

afterAll(async () => {
  await app.close()
  await closeDb()
})

beforeEach(async () => {
  clearCapturedCodes()
  await db()`delete from login_code`
})

async function requestCode(phone: string) {
  return app.inject({ method: 'POST', url: '/auth/otp/request', payload: { phone } })
}
function lastCodeFor(phone: string): string {
  const m = [...capturedCodes()].reverse().find((c) => c.to === phone)
  if (!m) throw new Error(`no code sent to ${phone}`)
  return m.code
}

describe('WhatsApp sign-in', () => {
  it('signs a teacher in with the code sent to their number', async () => {
    const req = await requestCode('98000 00001')
    expect(req.statusCode).toBe(200)
    const code = lastCodeFor(TEACHER_PHONE)
    expect(code).toMatch(/^\d{6}$/)

    const res = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: '9800000001', code } })
    expect(res.statusCode).toBe(200)
    expect(res.json().user.roles).toContain('teacher')
    expect(res.json().token).toBeUndefined()
    const cookie = res.cookies.find((c) => c.name === 'edunova_session')
    expect(cookie?.httpOnly).toBe(true)
  })

  it('answers the same for an unknown number and sends nothing', async () => {
    const known = await requestCode('9800000001')
    const unknown = await requestCode('9123456789')
    expect(unknown.statusCode).toBe(200)
    expect(unknown.json().message).toBe(known.json().message)
    expect(capturedCodes().some((c) => c.to === '+919123456789')).toBe(false)
  })

  it('creates and links a parent account on first sign-in, then reuses it', async () => {
    await requestCode('+91 98000 00002')
    const first = await app.inject({
      method: 'POST',
      url: '/auth/otp/verify',
      payload: { phone: PARENT_PHONE, code: lastCodeFor(PARENT_PHONE), client: 'app' },
    })
    expect(first.statusCode).toBe(200)
    expect(first.json().user.roles).toEqual(['guardian'])
    expect(first.json().token).toMatch(/^[A-Za-z0-9_-]{20,}$/)

    // The app's bearer token works without a cookie.
    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${first.json().token}` },
    })
    expect(me.statusCode).toBe(200)
    expect(me.json().roles).toEqual(['guardian'])

    const [link] = await db()<{ user_id: string }[]>`select user_id from guardian where first_name = 'Priya'`
    expect(link?.user_id).toBe(first.json().user.id)

    await db()`delete from login_code`
    await requestCode(PARENT_PHONE)
    const again = await app.inject({
      method: 'POST',
      url: '/auth/otp/verify',
      payload: { phone: PARENT_PHONE, code: lastCodeFor(PARENT_PHONE) },
    })
    expect(again.json().user.id).toBe(first.json().user.id)
  })

  it('rejects a wrong code and kills the code after five wrong tries', async () => {
    await requestCode(TEACHER_PHONE)
    const code = lastCodeFor(TEACHER_PHONE)
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code: wrong } })
      expect(res.statusCode).toBe(401)
    }
    const late = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code } })
    expect(late.statusCode).toBe(401)
  })

  it('spends a code on first use', async () => {
    await requestCode(TEACHER_PHONE)
    const code = lastCodeFor(TEACHER_PHONE)
    const ok = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code } })
    expect(ok.statusCode).toBe(200)
    const replay = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code } })
    expect(replay.statusCode).toBe(401)
  })

  it('refuses an expired code', async () => {
    await requestCode(TEACHER_PHONE)
    const code = lastCodeFor(TEACHER_PHONE)
    await db()`update login_code set expires_at = now() - interval '1 second'`
    const res = await app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code } })
    expect(res.statusCode).toBe(401)
  })

  it('makes people wait 30 seconds between codes', async () => {
    expect((await requestCode(TEACHER_PHONE)).statusCode).toBe(200)
    expect((await requestCode(TEACHER_PHONE)).statusCode).toBe(429)
  })

  it('rejects a number that is not an Indian mobile', async () => {
    expect((await requestCode('12345')).statusCode).toBe(400)
  })

  it('still asks for the authenticator code when two-factor is on', async () => {
    await db()`update app_user set mfa_enabled = true, mfa_secret = 'JBSWY3DPEHPK3PXP' where phone = ${TEACHER_PHONE}`
    await requestCode(TEACHER_PHONE)
    const res = await app.inject({
      method: 'POST',
      url: '/auth/otp/verify',
      payload: { phone: TEACHER_PHONE, code: lastCodeFor(TEACHER_PHONE) },
    })
    expect(res.statusCode).toBe(401)
    expect(res.json().error.code).toBe('mfa_required')
    await db()`update app_user set mfa_enabled = false, mfa_secret = null where phone = ${TEACHER_PHONE}`
  })

  it('accepts a recovery code once, and caps wrong second factors', async () => {
    await db()`
      update app_user set mfa_enabled = true, mfa_secret = 'JBSWY3DPEHPK3PXP', mfa_recovery_codes = ${['AAAAA-BBBBB', 'CCCCC-DDDDD']}
       where phone = ${TEACHER_PHONE}
    `
    // Saved as readable text before migration 0020, which must keep them working.
    const migration = new URL('../../supabase/migrations/0020_hide_login_secrets.sql', import.meta.url)
    for (let i = 0; i < 2; i++) await db().unsafe(readFileSync(migration, 'utf8'))
    const verify = (code: string, totp: string) =>
      app.inject({ method: 'POST', url: '/auth/otp/verify', payload: { phone: TEACHER_PHONE, code, totp } })

    await requestCode(TEACHER_PHONE)
    expect((await verify(lastCodeFor(TEACHER_PHONE), 'aaaaa-bbbbb')).statusCode).toBe(200)
    const [user] = await db()<{ id: string; mfa_recovery_codes: string[] }[]>`
      select id, mfa_recovery_codes from app_user where phone = ${TEACHER_PHONE}
    `
    expect(user!.mfa_recovery_codes).toEqual([hashRecoveryCode(user!.id, 'ccccc ddddd')])

    await db()`delete from login_code`
    await requestCode(TEACHER_PHONE)
    const code = lastCodeFor(TEACHER_PHONE)
    for (let i = 0; i < 5; i++) {
      // The spent recovery code is as wrong as any other guess.
      expect((await verify(code, 'AAAAA-BBBBB')).json().error.code).toBe('mfa_required')
    }
    expect((await verify(code, 'CCCCC-DDDDD')).json().error.code).toBe('invalid_code')
    await db()`
      update app_user set mfa_enabled = false, mfa_secret = null, mfa_recovery_codes = null where phone = ${TEACHER_PHONE}
    `
  })

  it('voids an unused temporary password and skips the forced password change', async () => {
    await db()`update app_user set must_change_password = true where phone = ${TEACHER_PHONE}`
    await requestCode(TEACHER_PHONE)
    const res = await app.inject({
      method: 'POST',
      url: '/auth/otp/verify',
      payload: { phone: TEACHER_PHONE, code: lastCodeFor(TEACHER_PHONE) },
    })
    expect(res.statusCode).toBe(200)
    const [u] = await db()<{ must_change_password: boolean; password_hash: string }[]>`
      select must_change_password, password_hash from app_user where phone = ${TEACHER_PHONE}
    `
    expect(u?.must_change_password).toBe(false)
    expect(u?.password_hash).toBe('!unset')
    const pw = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'otp-teacher@test.school', password: 'CorrectHorseBattery9' },
    })
    expect(pw.statusCode).toBe(401)
  })

  it('never signs in a disabled account', async () => {
    await db()`update app_user set status = 'disabled' where phone = ${TEACHER_PHONE}`
    await requestCode(TEACHER_PHONE)
    const res = await app.inject({
      method: 'POST',
      url: '/auth/otp/verify',
      payload: { phone: TEACHER_PHONE, code: lastCodeFor(TEACHER_PHONE) },
    })
    expect(res.statusCode).toBe(401)
    await db()`update app_user set status = 'active' where phone = ${TEACHER_PHONE}`
  })
})
