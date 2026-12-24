import { env } from '../env.js'

/**
 * WhatsApp delivery of sign-in codes.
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
      const url = `https://graph.facebook.com/${e.WHATSAPP_API_VERSION}/${e.WHATSAPP_PHONE_NUMBER_ID}/messages`
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { authorization: `Bearer ${e.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            // The Cloud API takes the number without the leading "+".
            to: msg.to.replace(/^\+/, ''),
            type: 'template',
            template: {
              name: e.WHATSAPP_TEMPLATE,
              language: { code: e.WHATSAPP_TEMPLATE_LANG },
              components: [
                { type: 'body', parameters: [{ type: 'text', text: msg.code }] },
                { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: msg.code }] },
              ],
            },
          }),
          signal: AbortSignal.timeout(10_000),
        })
        if (!res.ok) {
          // Keep Meta's reason (e.g. 132001 "template does not exist") so the
          // log says what to fix. The body never contains the token.
          const body = (await res.json().catch(() => null)) as {
            error?: { code?: number; message?: string; error_data?: { details?: string } }
          } | null
          const why = body?.error
          const detail = why ? `: ${why.code ?? '?'} ${why.error_data?.details ?? why.message ?? ''}`.trimEnd() : ''
          return { delivered: false, error: `whatsapp_http_${res.status}${detail}`.slice(0, 300) }
        }
        return { delivered: true }
      } catch (err) {
        return { delivered: false, error: err instanceof Error ? err.message : 'whatsapp_failed' }
      }
    }
  }
}
