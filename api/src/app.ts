import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { ZodError } from 'zod'
import postgres from 'postgres'
import { env } from './env.js'
import { hashToken } from './auth/session.js'
import { contextPlugin, sessionToken } from './plugins/context.js'
import { authRoutes } from './auth/routes.js'
import { otpRoutes } from './auth/otp.js'
import { parentRoutes } from './modules/parent/routes.js'
import { teacherRoutes } from './modules/teacher/routes.js'
import { studentRoutes } from './modules/students/routes.js'
import { dashboardRoutes } from './modules/dashboard/routes.js'
import { schoolRoutes } from './modules/school/routes.js'
import { enrolmentRoutes } from './modules/enrolment/routes.js'
import { attendanceRoutes } from './modules/attendance/routes.js'
import { staffRoutes } from './modules/staff/routes.js'
import { staffAttendanceRoutes } from './modules/staff/attendance.js'
import { homeworkRoutes } from './modules/homework/routes.js'
import { noticeRoutes } from './modules/notices/routes.js'
import { examRoutes } from './modules/exams/routes.js'
import { concessionRoutes } from './modules/fees/concessions.js'
import { duesRoutes } from './modules/fees/dues.js'
import { oldDuesRoutes } from './modules/fees/old-dues.js'
import { reportRoutes } from './modules/reports/routes.js'
import { planImportRoutes } from './modules/fees/plan-import.js'
import { planRoutes } from './modules/fees/plans.js'
import { feeRoutes } from './modules/fees/routes.js'
import { studentImportRoutes } from './modules/students/import.js'
import { guardianRoutes } from './modules/students/guardians.js'
import { promotionRoutes } from './modules/enrolment/promotion.js'
import { onlinePaymentRoutes } from './modules/fees/online.js'
import { alertRoutes } from './modules/alerts/routes.js'
import { fileRoutes } from './modules/files/routes.js'
import { timetableRoutes } from './modules/timetable/routes.js'
import { leaveRoutes } from './modules/leave/routes.js'
import { lessonRoutes } from './modules/lessons/routes.js'
import { certificateRoutes } from './modules/certificates/routes.js'
import { governmentRoutes } from './modules/government/routes.js'
import { historyRoutes } from './modules/history/routes.js'
import { AppError, tooManyRequests } from './lib/errors.js'
import { db } from './db/client.js'

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env().LOG_LEVEL,
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
    },
    trustProxy: true,
    disableRequestLogging: env().NODE_ENV === 'test',
  })

  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(cors, {
    origin: env().CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  })
  await app.register(cookie)

  /**
   * Global ceiling. Login gets its own much tighter limit below — credential
   * stuffing is the attack that matters against a school portal.
   */
  const isGateway = (request: FastifyRequest) => request.url.startsWith('/webhooks/razorpay')
  await app.register(rateLimit, {
    // Razorpay reports every school's payments from a few addresses, and each
    // report is checked by its signature before it costs anything.
    max: (request) => (isGateway(request) ? env().RATE_LIMIT_ADDRESS_MAX : env().RATE_LIMIT_MAX),
    timeWindow: '1 minute',
    keyGenerator: (request) => {
      const token = isGateway(request) ? null : sessionToken(request)
      return token ? `person:${hashToken(token)}` : isGateway(request) ? `gateway:${request.ip}` : request.ip
    },
    // Tests would otherwise trip the limiter and fail intermittently.
    global: env().NODE_ENV !== 'test' || env().RATE_LIMIT_IN_TESTS,
  })
  // A made-up session would dodge the limit above, so the address has one too.
  const addressLimit = app.createRateLimit({
    max: env().RATE_LIMIT_ADDRESS_MAX,
    timeWindow: '1 minute',
    keyGenerator: (request) => `address:${request.ip}`,
    allowList: (request) => isGateway(request) || request.url === '/health',
  })
  app.addHook('onRequest', async (request) => {
    if (env().NODE_ENV === 'test' && !env().RATE_LIMIT_IN_TESTS) return
    const limit = await addressLimit(request)
    if (!limit.isAllowed && limit.isExceeded) throw tooManyRequests('Too many requests. Please slow down.')
  })

  await app.register(contextPlugin)

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'validation_failed',
          message: 'Some fields need attention.',
          fields: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      })
    }

    if (error instanceof AppError) {
      if (error.status >= 500) request.log.error({ err: error, internal: error.internal })
      return reply.code(error.status).send({ error: { code: error.code, message: error.message } })
    }

    if (error instanceof postgres.PostgresError) {
      // Constraint violations from migrations 0004-0009 are real business
      // rules. Surface them as 409s rather than 500s, but never leak the
      // constraint name or SQL to the client.
      request.log.warn({ err: error, constraint: error.constraint_name }, 'database constraint rejected write')
      if (error.code === '23505') {
        return reply.code(409).send({ error: { code: 'conflict', message: 'That record already exists.' } })
      }
      if (error.code === '23503' || error.code === '23514' || error.code === '23P01') {
        return reply.code(400).send({ error: { code: 'invalid_data', message: 'That change is not allowed.' } })
      }
      if (error.code === '2F003' || error.code === '38002') {
        return reply.code(409).send({ error: { code: 'immutable_record', message: error.message } })
      }
    }

    if ((error as { statusCode?: number }).statusCode === 429) {
      return reply.code(429).send({
        error: { code: 'too_many_requests', message: 'Too many requests. Please slow down.' },
      })
    }

    // Fastify's own refusals: too big, wrong type, broken JSON.
    const status = (error as { statusCode?: number }).statusCode
    if (status && status >= 400 && status < 500) {
      const message =
        status === 413 ? 'That is too big to send.' : status === 415 ? 'That kind of file is not accepted.' : 'That request could not be read.'
      return reply.code(status).send({ error: { code: 'bad_request', message } })
    }

    request.log.error({ err: error }, 'unhandled error')
    return reply
      .code(500)
      .send({ error: { code: 'internal_error', message: 'Something went wrong on our side.' } })
  })

  app.get('/health', { config: { public: true } }, async () => {
    await db()`select 1`
    return { status: 'ok', at: new Date().toISOString() }
  })

  await app.register(
    async (scoped) => {
      const timeWindow = `${env().LOGIN_RATE_WINDOW_MINUTES} minutes`
      // These guess at nothing, and /auth/me runs on every page load. A whole
      // school shares one address, so counting them here signed people out.
      // The global ceiling above still applies.
      const allowList = (request: FastifyRequest) =>
        ['/auth/me', '/auth/logout', '/auth/logout-all'].includes(request.url.split('?')[0]!)

      // Counted apart, so the room this leaves cannot be spent on passwords.
      const byCode = (request: FastifyRequest) => request.url.startsWith('/auth/otp/')
      await scoped.register(rateLimit, {
        max: (request) => (byCode(request) ? env().LOGIN_CODE_RATE_LIMIT_MAX : env().LOGIN_RATE_LIMIT_MAX),
        timeWindow,
        keyGenerator: (request) => `${request.ip}:${byCode(request) ? 'code' : 'login'}`,
        enableDraftSpec: true,
        allowList,
      })

      // request.ip is whatever X-Forwarded-For claims, and anyone calling the
      // API directly can write a new one each time. Cloudflare, in front of
      // Render, sets this header itself and refuses requests that bring one.
      const callerLimit = scoped.createRateLimit({
        max: env().LOGIN_RATE_LIMIT_CALLER_MAX,
        timeWindow,
        keyGenerator: (request) => `${request.headers['cf-connecting-ip'] ?? request.socket.remoteAddress}:caller`,
        allowList,
      })
      scoped.addHook('onRequest', async (request) => {
        const limit = await callerLimit(request)
        if (!limit.isAllowed && limit.isExceeded) throw tooManyRequests('Too many attempts. Try again in a few minutes.')
      })

      await scoped.register(authRoutes)
      await scoped.register(otpRoutes)
    },
    { prefix: '' },
  )

  await app.register(studentRoutes)
  await app.register(dashboardRoutes)
  await app.register(schoolRoutes)
  await app.register(enrolmentRoutes)
  await app.register(attendanceRoutes)
  await app.register(staffRoutes)
  await app.register(staffAttendanceRoutes)
  await app.register(noticeRoutes)
  await app.register(homeworkRoutes)
  await app.register(examRoutes)
  await app.register(parentRoutes)
  await app.register(teacherRoutes)
  await app.register(feeRoutes)
  await app.register(planRoutes)
  await app.register(concessionRoutes)
  await app.register(oldDuesRoutes)
  await app.register(planImportRoutes)
  await app.register(reportRoutes)
  await app.register(duesRoutes)
  await app.register(studentImportRoutes)
  await app.register(guardianRoutes)
  await app.register(promotionRoutes)
  await app.register(onlinePaymentRoutes)
  await app.register(fileRoutes)
  await app.register(timetableRoutes)
  await app.register(leaveRoutes)
  await app.register(lessonRoutes)
  await app.register(certificateRoutes)
  await app.register(governmentRoutes)
  await app.register(historyRoutes)
  // fp-style: its onResponse hook must see every route, so it is not encapsulated.
  await alertRoutes(app)

  return app
}
