import { createSign } from 'node:crypto'
import { env, parseServiceAccount } from '../env.js'

/**
 * Firebase Cloud Messaging, HTTP v1.
 * https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages
 */
export type PushMessage = {
  /** The phone's Firebase installation ID, which replaced registration tokens. */
  token: string
  title: string
  body: string
  data: Record<string, string>
  /** A repeat with the same tag replaces the first on the phone. */
  tag: string
}
/** gone: the app was removed from that phone, so forget it. */
export type PushResult = 'sent' | 'gone' | 'failed'

const captured: PushMessage[] = []
export const capturedPushes = (): readonly PushMessage[] => captured
export const clearCapturedPushes = () => void (captured.length = 0)

let access: { token: string; until: number } | null = null

async function accessToken(): Promise<string> {
  if (access && access.until > Date.now() + 60_000) return access.token
  const account = parseServiceAccount(env().FIREBASE_SERVICE_ACCOUNT)
  const now = Math.floor(Date.now() / 1000)
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`
  const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url')
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Google refused the Firebase key (${res.status}).`)
  const body = (await res.json()) as { access_token: string; expires_in: number }
  access = { token: body.access_token, until: Date.now() + body.expires_in * 1000 }
  return access.token
}

export async function sendPush(msg: PushMessage): Promise<PushResult> {
  switch (env().PUSH_DRIVER) {
    case 'off':
      return 'failed'
    case 'capture':
      if (msg.token.startsWith('gone-')) return 'gone'
      if (msg.token.startsWith('fail-')) return 'failed'
      captured.push(msg)
      return 'sent'
    case 'console':
      console.warn(`[push:console driver, dev only] ${msg.title} | ${msg.body}`)
      return 'sent'
    case 'fcm': {
      const { project_id } = parseServiceAccount(env().FIREBASE_SERVICE_ACCOUNT)
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${project_id}/messages:send`, {
        method: 'POST',
        headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            fid: msg.token,
            notification: { title: msg.title, body: msg.body },
            data: msg.data,
            android: { priority: 'high', notification: { channel_id: 'school', tag: msg.tag } },
            apns: { headers: { 'apns-collapse-id': msg.tag }, payload: { aps: { sound: 'default' } } },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (res.ok) return 'sent'
      const detail = (await res.json().catch(() => null)) as { error?: { details?: { errorCode?: string }[] } } | null
      const code = detail?.error?.details?.find((d) => d.errorCode)?.errorCode
      if (res.status === 404 || code === 'UNREGISTERED') return 'gone'
      if (res.status === 401) access = null
      // The phone's ID never goes in the log.
      console.error(`[push] Firebase answered ${res.status} ${code ?? ''}`)
      return 'failed'
    }
  }
}
