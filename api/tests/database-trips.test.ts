import { connect, createServer, type AddressInfo, type Server } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { closeDb, db } from '../src/db/client.js'
import { env, resetEnvCache } from '../src/env.js'
import { createStudentWithEnrolment, createUser, login, makeApp, resetSchool, type Fixture } from './helpers.js'

/**
 * The database can be a long way from the server, so what makes a page slow is
 * how many times a request goes there and back, not how hard the queries are.
 * It was 19 for the simplest page and 29 for the dashboard. This counts them.
 */
let app: FastifyInstance
let relay: Server
let trips = 0
const direct = process.env.DATABASE_URL
let cookie: string
let fixture: Fixture

beforeAll(async () => {
  fixture = await resetSchool()
  await createUser({ tenantId: fixture.tenantId, email: 'admin@test.school', role: 'admin' })

  const target = new URL(env().DATABASE_URL)
  const real = { port: Number(target.port || 5432), host: target.hostname || 'localhost' }
  relay = createServer((client) => {
    const server = connect(real)
    let answered = true
    client.on('data', (sent) => {
      if (answered) trips += 1
      answered = false
      server.write(sent)
    })
    server.on('data', (reply) => {
      answered = true
      client.write(reply)
    })
    client.on('close', () => server.destroy())
    server.on('close', () => client.destroy())
    for (const socket of [client, server]) socket.on('error', () => {})
  })
  await new Promise<void>((ready) => relay.listen(0, '127.0.0.1', ready))

  await closeDb()
  target.hostname = '127.0.0.1'
  target.port = String((relay.address() as AddressInfo).port)
  process.env.DATABASE_URL = target.href
  process.env.DB_POOL_MAX = '1'
  resetEnvCache()
  app = await makeApp()
  cookie = await login(app, 'admin@test.school')
})

afterAll(async () => {
  await app.close()
  await closeDb()
  relay.close()
  process.env.DATABASE_URL = direct
  delete process.env.DB_POOL_MAX
  resetEnvCache()
})

/** After a first visit: the first use of a query on a connection costs one more. */
async function tripsFor(url: string): Promise<number> {
  const visit = () => app.inject({ method: 'GET', url, headers: { cookie } })
  await visit()
  trips = 0
  expect((await visit()).statusCode).toBe(200)
  return trips
}

it('checks who is asking in one question, inside one transaction', async () => {
  expect(await tripsFor('/auth/me')).toBeLessThanOrEqual(3)
})

it('opens a simple page, and the dashboard, in six', async () => {
  expect(await tripsFor('/students')).toBeLessThanOrEqual(6)
  expect(await tripsFor('/dashboard/summary')).toBeLessThanOrEqual(6)
})

it('saves a whole class in as many as one child', async () => {
  const pupils: { enrolmentId: string }[] = []
  for (let n = 1; n <= 12; n += 1) {
    pupils.push(await createStudentWithEnrolment({ fixture, admissionNo: `T-${n}`, firstName: `Pupil ${n}`, sectionId: fixture.sectionA }))
  }
  const save = async (date: string, count: number, status: string) => {
    trips = 0
    const res = await app.inject({
      method: 'POST', url: '/attendance/register', headers: { cookie },
      payload: { sectionId: fixture.sectionA, date, entries: pupils.slice(0, count).map((p) => ({ enrolmentId: p.enrolmentId, status })) },
    })
    expect(res.statusCode).toBe(200)
    return trips
  }
  // Each shape once first, as above.
  for (const count of [1, 12]) await save(`2026-07-0${count === 1 ? 1 : 2}`, count, 'present')
  const one = await save('2026-07-06', 1, 'present')
  expect(await save('2026-07-07', 12, 'present')).toBeLessThanOrEqual(one)
  await save('2026-07-07', 12, 'late')
  expect(await save('2026-07-07', 12, 'absent')).toBeLessThanOrEqual(one + 1)
})

it('still asks every time, so losing a role or the account counts at once', async () => {
  expect(await tripsFor('/students')).toBeGreaterThan(0)
  const status = async () => (await app.inject({ method: 'GET', url: '/students', headers: { cookie } })).statusCode
  await db()`delete from user_role`
  expect(await status()).toBe(403)
  await db()`update app_user set status = 'disabled'`
  expect(await status()).toBe(401)
  expect(await db()`select 1 from user_session`).toHaveLength(0)
})
