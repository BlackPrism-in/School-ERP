import { env } from '../env.js'

/**
 * WhatsApp: sign-in codes, and alerts to parents the app can't reach.
 *
 *   cloud   — Meta's WhatsApp Cloud API, with an approved "authentication"
 *             template. The code goes in twice: the body and the copy-code
 *             button. Expiry is set on the template itself (5 minutes).
 *   console — prints the code to the log. Development only.
 *   capture — keeps messages in memory for tests.
 *   off     — WhatsApp sign-in is not available; the API says so plainly
 *             instead of pretending a code was sent.
 */

export type CodeMessage = { to: string; code: string }

const captured: CodeMessage[] = []
export function capturedCodes(): readonly CodeMessage[] {
  return captured
}
export function clearCapturedCodes(): void {
  captured.length = 0
}

export function whatsappEnabled(): boolean {
  return env().WHATSAPP_DRIVER !== 'off'
}

export async function sendLoginCode(msg: CodeMessage): Promise<{ delivered: boolean; error?: string }> {
  const e = env()
  switch (e.WHATSAPP_DRIVER) {
    case 'off':
      return { delivered: false, error: 'whatsapp_off' }
    case 'capture':
      captured.push(msg)
      return { delivered: true }
    case 'console':
      console.warn(`[whatsapp:console driver, dev only] sign-in code for ${msg.to}: ${msg.code}`)
      return { delivered: true }
    case 'cloud': {
      const res = await post(msg.to, e.WHATSAPP_TEMPLATE, e.WHATSAPP_TEMPLATE_LANG, [
        { type: 'body', parameters: [{ type: 'text', text: msg.code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: msg.code }] },
      ])
      return res.ok ? { delivered: true } : { delivered: false, error: res.error }
    }
  }
}

type Posted = { ok: true; id: string | null } | { ok: false; code: number | null; status: number | null; error: string }

/** One approved template to one person, through Meta's Cloud API. */
async function post(to: string, name: string, language: string, components: object[]): Promise<Posted> {
  const e = env()
  try {
    const res = await fetch(`https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${e.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        // The Cloud API takes the number without the leading "+".
        to: to.replace(/^\+/, ''),
        type: 'template',
        template: { name, language: { code: language }, components },
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const body = (await res.json().catch(() => null)) as {
      messages?: { id?: string }[]
      error?: { code?: number; message?: string; error_data?: { details?: string } }
    } | null
    if (res.ok) return { ok: true, id: body?.messages?.[0]?.id ?? null }
    // Keep Meta's reason (e.g. 132001 "template does not exist") so the
    // log says what to fix. The body never contains the token.
    const why = body?.error
    const detail = why ? `: ${why.code ?? '?'} ${why.error_data?.details ?? why.message ?? ''}`.trimEnd() : ''
    return { ok: false, code: why?.code ?? null, status: res.status, error: `whatsapp_http_${res.status}${detail}`.slice(0, 300) }
  } catch (err) {
    return { ok: false, code: null, status: null, error: err instanceof Error ? err.message : 'whatsapp_failed' }
  }
}

// ---------------------------------------------------------------- alerts

export type AlertMessage = { to: string; template: string; language: string; values: string[] }
/** retry: worth another go in a few minutes. refused: it never will be. */
export type AlertResult = { result: 'sent'; id: string | null } | { result: 'retry' | 'refused'; problem: string }

const capturedAlerts: AlertMessage[] = []
export const capturedWhatsApps = (): readonly AlertMessage[] => capturedAlerts
export const clearCapturedWhatsApps = () => void (capturedAlerts.length = 0)

/** Meta's error numbers, in words the school office can act on. */
export function whatsAppProblem(code: number | null | undefined): string {
  switch (code) {
    case 131026:
      return 'This number could not be reached on WhatsApp.'
    case 130403:
    case 131050:
      return 'This parent has blocked or stopped our WhatsApp messages.'
    case 132001:
    case 132015:
    case 132016:
      return 'Meta has not approved this message yet.'
    case 131042:
      return 'The WhatsApp account needs money added. Tell BlackPrism.'
    case 130429:
    case 131048:
    case 131056:
    case 80007:
      return 'WhatsApp is limiting how many messages we can send.'
    default:
      return 'WhatsApp did not deliver it.'
  }
}

const TRY_AGAIN = new Set([4, 80007, 130429, 131000, 131016, 131056, 133004])

export async function sendWhatsAppAlert(msg: AlertMessage): Promise<AlertResult> {
  switch (env().WHATSAPP_DRIVER) {
    case 'off':
      return { result: 'refused', problem: 'WhatsApp is not connected.' }
    case 'capture':
      if (msg.to.endsWith('0009')) return { result: 'refused', problem: whatsAppProblem(131026) }
      if (msg.to.endsWith('0008')) return { result: 'retry', problem: whatsAppProblem(130429) }
      capturedAlerts.push(msg)
      return { result: 'sent', id: `wamid.test.${capturedAlerts.length}.${Date.now()}` }
    case 'console':
      console.warn(`[whatsapp:console driver, dev only] ${msg.template} (${msg.language}) ${msg.values.join(' | ')}`)
      return { result: 'sent', id: null }
    case 'cloud': {
      const res = await post(msg.to, msg.template, msg.language, [
        { type: 'body', parameters: msg.values.map((text) => ({ type: 'text', text })) },
      ])
      if (res.ok) return { result: 'sent', id: res.id }
      // The parent's number never goes in the log.
      console.error(`[whatsapp] ${msg.template}: ${res.error.replaceAll(msg.to.replace(/^\+/, ''), '…')}`)
      const again = res.status === null || res.status >= 500 || res.status === 429 || (res.code !== null && TRY_AGAIN.has(res.code))
      return { result: again ? 'retry' : 'refused', problem: whatsAppProblem(res.code) }
    }
  }
}
