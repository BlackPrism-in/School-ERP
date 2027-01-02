import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from '../src/db/client.js'
import { resetEnvCache } from '../src/env.js'
import { createUser, login, resetSchool } from './helpers.js'

/**
 * The rest of the suite runs with the login throttle effectively disabled, so
 * it is verified here in isolation with a deliberately tiny limit. Credential
 * stuffing is the attack that actually matters against a school portal.
 */
describe('login rate limiting', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js').buildApp>>

  beforeAll(async () => {
    const fixture = await resetSchool()
    await createUser({ tenantId: fixture.tenantId, email: 'throttle@test.school', role: 'teacher' })

    // env() memoises on first read — and resetSchool() has already triggered
    // it via the db client — so the cache must be cleared before buildApp
    // reads the lowered limit.
    process.env.LOGIN_RATE_LIMIT_MAX = '3'
    process.env.LOGIN_RATE_LIMIT_CALLER_MAX = '6'
    process.env.LOGIN_CODE_RATE_LIMIT_MAX = '5'
    resetEnvCache()

    const { buildApp } = await import('../src/app.js')
    app = await buildApp()
    await app.ready()
  })

  afterAll(async () => {
    delete process.env.LOGIN_RATE_LIMIT_MAX
    delete process.env.LOGIN_RATE_LIMIT_CALLER_MAX
    delete process.env.LOGIN_CODE_RATE_LIMIT_MAX
    resetEnvCache()
    await app.close()
  })

  it('throttles repeated attempts from one IP', async () => {
    const attempt = () =>
      app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'throttle@test.school', password: 'WrongPassword123' },
        remoteAddress: '203.0.113.10',
      })

    const statuses: number[] = []
    for (let i = 0; i < 5; i += 1) statuses.push((await attempt()).statusCode)

    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0)
    expect(statuses[0]).toBe(401)
  })

  it('cannot be got round by claiming a new address each time', async () => {
    const from = async (claimed: string, caller: string) =>
      (await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: { email: 'nobody@test.school', password: 'WrongPassword123' },
        headers: { 'x-forwarded-for': claimed, 'cf-connecting-ip': caller },
      })).statusCode

    const statuses: number[] = []
    for (let i = 0; i < 8; i += 1) statuses.push(await from(`198.51.100.${i}`, '203.0.113.50'))
    expect(statuses).toEqual([401, 401, 401, 401, 401, 401, 429, 429])
    expect(await from('198.51.100.99', '203.0.113.51')).toBe(401)
  })

  it('gives WhatsApp codes more room than passwords, each counted apart', async () => {
    const send = async (url: string, payload: object, caller: string) =>
      (await app.inject({ method: 'POST', url, payload, remoteAddress: '203.0.113.20', headers: { 'cf-connecting-ip': caller } })).statusCode
    const code = { phone: '9000000001', code: '123456' }
    const codes: number[] = []
    for (let i = 0; i < 6; i += 1) codes.push(await send('/auth/otp/verify', code, '203.0.113.21'))
    expect(codes).toEqual([401, 401, 401, 401, 401, 429])

    const password = { email: 'nobody@test.school', password: 'WrongPassword123' }
    const passwords: number[] = []
    for (let i = 0; i < 4; i += 1) passwords.push(await send('/auth/login', password, '203.0.113.22'))
    expect(passwords).toEqual([401, 401, 401, 429])
  })

  it('does not count page loads of people already signed in', async () => {
    const cookie = await login(app, 'throttle@test.school')
    for (let i = 0; i < 10; i += 1) {
      const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie } })
      expect(me.statusCode).toBe(200)
    }
  })
})

describe('the limit on everything else', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js').buildApp>>
  const cookies: string[] = []
  const limits = { RATE_LIMIT_IN_TESTS: 'true', RATE_LIMIT_MAX: '5', RATE_LIMIT_ADDRESS_MAX: '12', LOGIN_RATE_LIMIT_MAX: '100' }

  beforeAll(async () => {
    Object.assign(process.env, limits)
    resetEnvCache()
    const { buildApp } = await import('../src/app.js')
    app = await buildApp()
    await app.ready()
    for (let i = 0; i < 2; i += 1) cookies.push(await login(app, 'throttle@test.school'))
  })
  afterAll(async () => {
    for (const key of Object.keys(limits)) delete process.env[key]
    resetEnvCache()
    await app.close()
    await closeDb()
  })
  const ask = async (address: string, headers: Record<string, string>, url = '/auth/me') =>
    (await app.inject({ method: url.startsWith('/webhooks') ? 'POST' : 'GET', url, headers, remoteAddress: address })).statusCode
  const many = async (n: number, run: (i: number) => Promise<number>) => {
    const all: number[] = []
    for (let i = 0; i < n; i += 1) all.push(await run(i))
    return all
  }

  it('counts each person, not everyone on the same Wi-Fi', async () => {
    expect(await many(6, () => ask('203.0.113.60', { cookie: cookies[0]! }))).toEqual([200, 200, 200, 200, 200, 429])
    expect(await many(5, () => ask('203.0.113.60', { cookie: cookies[1]! }))).toEqual([200, 200, 200, 200, 200])
  })
  it('cannot be got round by making up a new session each time', async () => {
    const made = await many(14, (i) => ask('203.0.113.61', { authorization: `Bearer made-up-session-number-${i}` }))
    expect(made.filter((s) => s === 401)).toHaveLength(12)
    expect(made.slice(12)).toEqual([429, 429])
  })
  it('lets the payment gateway report more than one person could ask', async () => {
    expect(await many(13, () => ask('203.0.113.62', {}, '/webhooks/razorpay'))).toEqual([...Array<number>(12).fill(400), 429])
  })
})
