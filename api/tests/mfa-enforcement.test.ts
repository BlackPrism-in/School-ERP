import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { closeDb } from '../src/db/client.js'
import { resetEnvCache } from '../src/env.js'
import { generateCode } from '../src/auth/totp.js'
import { createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

let app: FastifyInstance
let fixture: Fixture

beforeAll(async () => {
  vi.stubEnv('MFA_ENFORCEMENT', 'on')
  resetEnvCache()
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'gate-admin@test.school', role: 'admin' })
  await createUser({ tenantId: fixture.tenantId, email: 'gate-teacher@test.school', role: 'teacher' })
  await createUser({ tenantId: fixture.tenantId, email: 'gate-other@test.school', role: 'admin' })
  app = await makeApp()
})

afterAll(async () => {
  await app.close()
  await closeDb()
  vi.unstubAllEnvs()
  resetEnvCache()
})

const get = (url: string, cookie: string) => app.inject({ method: 'GET', url, headers: { cookie } })
const post = (url: string, cookie: string, payload?: object) =>
  app.inject({ method: 'POST', url, headers: { cookie }, ...(payload ? { payload } : {}) })

describe('two-factor is required for admins', () => {
  it('lets an admin without two-factor do nothing but set it up', async () => {
    const cookie = await login(app, 'gate-admin@test.school')

    const blocked = await get('/students', cookie)
    expect(blocked.statusCode).toBe(403)
    expect(blocked.json().error.code).toBe('mfa_enrolment_required')

    const me = await get('/auth/me', cookie)
    expect(me.statusCode).toBe(200)
    expect(me.json().mfaEnrolmentRequired).toBe(true)

    const begin = await post('/auth/mfa/begin', cookie)
    expect(begin.statusCode).toBe(200)
    const confirm = await post('/auth/mfa/confirm', cookie, { code: generateCode(begin.json().secret) })
    expect(confirm.statusCode).toBe(200)

    expect((await get('/students', cookie)).statusCode).toBe(200)
  })

  it('does not stop roles that do not need two-factor', async () => {
    const cookie = await login(app, 'gate-teacher@test.school')
    expect((await get('/auth/me', cookie)).json().mfaEnrolmentRequired).toBe(false)
    expect((await get('/notices', cookie)).statusCode).toBe(200)
  })
})

describe('sign out everywhere', () => {
  it('ends every session of the user, and only theirs', async () => {
    const laptop = await login(app, 'gate-other@test.school')
    const phone = await login(app, 'gate-other@test.school')
    const someoneElse = await login(app, 'gate-teacher@test.school')

    const res = await post('/auth/logout-all', phone)
    expect(res.statusCode).toBe(200)
    expect(res.cookies.find((c) => c.name === 'edunova_session')?.value).toBe('')

    expect((await get('/auth/me', laptop)).statusCode).toBe(401)
    expect((await get('/auth/me', phone)).statusCode).toBe(401)
    expect((await get('/auth/me', someoneElse)).statusCode).toBe(200)
  })
})
