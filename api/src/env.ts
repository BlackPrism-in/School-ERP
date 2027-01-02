import { z } from 'zod'

const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1')

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().min(1),
  /**
   * Role the API downgrades to for every request transaction. It must not be
   * the table owner and must not have BYPASSRLS — that is what makes the
   * tenant-isolation policies in migration 0010 meaningful. Set to an empty
   * string only when connecting as erp_app directly.
   */
  DB_APP_ROLE: z.string().default('erp_app'),
  DB_POOL_MAX: z.coerce.number().int().positive().default(10),

  /**
   * Single-tenant deployment: every request resolves to this school. When we
   * go multi-tenant this is replaced by subdomain resolution.
   */
  TENANT_SLUG: z.string().min(1),

  SESSION_COOKIE_NAME: z.string().default('edunova_session'),
  /**
   * People stay signed in until they sign out. A session only lapses after
   * this long with no use at all (90 days): nobody active ever sees it, and a
   * forgotten device or a stolen cookie does not stay valid forever.
   */
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(90 * 24),
  /**
   * Extend a session on use once it has this little left. Default: renew when
   * it is more than a day old, so it is written at most once a day per person.
   */
  SESSION_RENEW_WITHIN_HOURS: z.coerce.number().int().positive().default(89 * 24),
  /** Optional hard limit from sign-in. Unset: no limit, sign-out ends it. */
  SESSION_MAX_DAYS: z.coerce.number().int().positive().optional(),
  COOKIE_SECURE: bool.default(true),
  COOKIE_DOMAIN: z.string().optional(),

  /** Failed logins before the account locks. */
  /** Requests a minute for one signed-in person, or for one address when nobody is signed in. */
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  /**
   * The same for everyone behind one address. Much higher: a whole staff shares
   * the school's Wi-Fi, and a phone company puts many homes behind one address.
   */
  RATE_LIMIT_ADDRESS_MAX: z.coerce.number().int().positive().default(3000),
  /** Only the limiter's own tests turn this on. */
  RATE_LIMIT_IN_TESTS: bool.default(false),
  /** Per-IP login attempts allowed in LOGIN_RATE_WINDOW_MINUTES, before the throttle. */
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /**
   * The same for WhatsApp codes, which take two requests a person. Higher, so a
   * parents' meeting can sign in on the school's Wi-Fi. Each number still gets
   * only a few codes an hour, and five wrong tries end a code.
   */
  LOGIN_CODE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  /**
   * The same, per machine that really opened the connection. Much higher: the
   * website's visitors all arrive through a few of Vercel's machines.
   */
  LOGIN_RATE_LIMIT_CALLER_MAX: z.coerce.number().int().positive().default(200),
  LOGIN_RATE_WINDOW_MINUTES: z.coerce.number().int().positive().default(5),

  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),

  /**
   * How long after marking attendance a record can be amended as a normal
   * edit. Beyond this it becomes a *correction*: it needs the
   * attendance.correct permission, a written reason, and it is recorded in
   * attendance_correction as well as the audit log.
   */
  ATTENDANCE_EDIT_WINDOW_HOURS: z.coerce.number().int().positive().default(48),

  /** Public URL of the frontend; used to build links in emails. */
  APP_URL: z.string().url().default('http://localhost:5173'),

  /**
   * smtp = real delivery · console = log it (development) ·
   * capture = keep in memory (tests). Production refuses anything but smtp.
   */
  MAIL_DRIVER: z.enum(['smtp', 'console', 'capture']).default('console'),

  /** WhatsApp sign-in codes: cloud (Meta), console (dev), capture (tests), off. */
  WHATSAPP_DRIVER: z.enum(['cloud', 'console', 'capture', 'off']).default('console'),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TEMPLATE: z.string().default('edunova_login'),
  WHATSAPP_TEMPLATE_LANG: z.string().default('en'),
  WHATSAPP_API_VERSION: z.string().default('v27.0'),
  /**
   * Meta's reports on what was delivered, and parents who reply STOP. The app
   * secret proves a report is Meta's; the verify token is any phrase, typed
   * here and in Meta's webhook page. Without both, reports are not accepted.
   */
  WHATSAPP_APP_SECRET: z.string().min(16).optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(8).optional(),
  LOGIN_CODE_TTL_MINUTES: z.coerce.number().int().positive().default(5),
  LOGIN_CODE_MAX_PER_HOUR: z.coerce.number().int().positive().default(5),
  // Super admin and admin must turn on two-factor before using anything else.
  // Only the general test suite turns this off; its own tests turn it on.
  MFA_ENFORCEMENT: z.enum(['on', 'off']).default('on'),
  MAIL_FROM: z.string().default('EduNova <no-reply@example.school>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),

  /**
   * Online fee payment. All three together switch it on; a key starting
   * rzp_test_ takes no real money. Each school is then set up in the app.
   */
  RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_\w+$/, 'Must start with rzp_test_ or rzp_live_').optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(8).optional(),
  RAZORPAY_API_URL: z.string().url().default('https://api.razorpay.com/v1'),

  /** Phone alerts. Pasting the Firebase service-account JSON switches them on. */
  FIREBASE_SERVICE_ACCOUNT: z.string().optional(),
  PUSH_DRIVER: z.enum(['fcm', 'console', 'capture', 'off']).default('off'),

  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
})

export type Env = z.infer<typeof schema>

let cached: Env | null = null

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // Production never falls back to printing codes: unset means off.
  const withDefaults = { ...source }
  if (source.NODE_ENV === 'production' && !source.WHATSAPP_DRIVER) withDefaults.WHATSAPP_DRIVER = 'off'
  // A dashboard field left empty means "not set", not "set to nothing".
  for (const key of ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET', 'FIREBASE_SERVICE_ACCOUNT', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN']) {
    withDefaults[key] = withDefaults[key]?.trim() || undefined
  }
  if (withDefaults.FIREBASE_SERVICE_ACCOUNT && !withDefaults.PUSH_DRIVER) withDefaults.PUSH_DRIVER = 'fcm'
  const parsed = schema.safeParse(withDefaults)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n')
    throw new Error(`Invalid environment configuration:\n${issues}`)
  }

  if (parsed.data.NODE_ENV === 'production' && !parsed.data.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE must be true in production.')
  }

  // A production deployment that silently logs password-reset links instead of
  // sending them would look like it works right up until a locked-out
  // administrator needs it.
  if (parsed.data.NODE_ENV === 'production') {
    if (parsed.data.MAIL_DRIVER !== 'smtp') {
      throw new Error('MAIL_DRIVER must be "smtp" in production.')
    }
    if (!parsed.data.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when MAIL_DRIVER is "smtp".')
    }
    // Printing sign-in codes to a production log would let anyone with log
    // access sign in as anyone.
    if (parsed.data.WHATSAPP_DRIVER === 'console' || parsed.data.WHATSAPP_DRIVER === 'capture') {
      throw new Error('WHATSAPP_DRIVER must be "cloud" or "off" in production.')
    }
    if (parsed.data.MFA_ENFORCEMENT !== 'on') {
      throw new Error('MFA_ENFORCEMENT must be "on" in production.')
    }
  }
  if (parsed.data.WHATSAPP_DRIVER === 'cloud') {
    if (!parsed.data.WHATSAPP_TOKEN || !parsed.data.WHATSAPP_PHONE_NUMBER_ID) {
      throw new Error('WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are required when WHATSAPP_DRIVER is "cloud".')
    }
  }
  const razorpay = [parsed.data.RAZORPAY_KEY_ID, parsed.data.RAZORPAY_KEY_SECRET, parsed.data.RAZORPAY_WEBHOOK_SECRET]
  if (razorpay.some(Boolean) && !razorpay.every(Boolean)) {
    throw new Error('Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET together, or none of them.')
  }
  // Here rather than on the first alert, so a bad paste stops the deploy.
  if (parsed.data.PUSH_DRIVER === 'fcm') parseServiceAccount(parsed.data.FIREBASE_SERVICE_ACCOUNT)
  if (parsed.data.NODE_ENV === 'production' && (parsed.data.PUSH_DRIVER === 'console' || parsed.data.PUSH_DRIVER === 'capture')) {
    throw new Error('PUSH_DRIVER must be "fcm" or "off" in production.')
  }

  return parsed.data
}

export type ServiceAccount = { project_id: string; client_email: string; private_key: string }

/** The JSON file Firebase downloads, pasted as it is or base64-encoded. */
export function parseServiceAccount(value: string | undefined): ServiceAccount {
  try {
    const text = value!.trim().startsWith('{') ? value! : Buffer.from(value!, 'base64').toString('utf8')
    return z
      .object({ project_id: z.string().min(1), client_email: z.string().min(1), private_key: z.string().includes('PRIVATE KEY') })
      .parse(JSON.parse(text))
  } catch {
    // Never include the value: it is a private key.
    throw new Error('FIREBASE_SERVICE_ACCOUNT must be the whole service-account JSON file from Firebase.')
  }
}

export function env(): Env {
  cached ??= loadEnv()
  return cached
}

/**
 * Test-only. Config is memoised on first read, so a test that needs different
 * settings must clear the cache before rebuilding the app.
 */
export function resetEnvCache(): void {
  cached = null
}
