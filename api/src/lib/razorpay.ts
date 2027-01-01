import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../env.js'
import { AppError } from './errors.js'

/**
 * Razorpay over its REST API. Amounts are whole paise, never floats.
 * https://razorpay.com/docs/api/orders/
 */

export type GatewayPayment = {
  id: string
  order_id: string | null
  amount: number
  currency: string
  status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed'
  error_description?: string | null
}

export function razorpayMode(): 'off' | 'test' | 'live' {
  const id = env().RAZORPAY_KEY_ID
  return !id ? 'off' : id.startsWith('rzp_live_') ? 'live' : 'test'
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: object): Promise<T> {
  const e = env()
  let res: Response
  try {
    res = await fetch(`${e.RAZORPAY_API_URL}${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${e.RAZORPAY_KEY_ID}:${e.RAZORPAY_KEY_SECRET}`).toString('base64')}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (err) {
    throw new AppError(502, 'gateway_unreachable', 'The payment service is not answering. Try again in a minute.', err)
  }
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as { error?: { code?: string; description?: string } } | null)?.error
    throw new AppError(502, 'gateway_refused', 'The payment service refused this. Please pay at the school office.', {
      status: res.status,
      ...detail,
    })
  }
  return (await res.json()) as T
}

export function createOrder(input: {
  receipt: string
  totalPaise: number
  /** The part that goes to the school's own account. */
  transfer: { account: string; paise: number } | null
}): Promise<{ id: string }> {
  return call('POST', '/orders', {
    amount: input.totalPaise,
    currency: 'INR',
    receipt: input.receipt,
    payment: {
      capture: 'automatic',
      capture_options: { automatic_expiry_period: 12, manual_expiry_period: 7200, refund_speed: 'optimum' },
    },
    ...(input.transfer
      ? { transfers: [{ account: input.transfer.account, amount: input.transfer.paise, currency: 'INR', on_hold: false }] }
      : {}),
  })
}

export async function paymentsOfOrder(orderId: string): Promise<GatewayPayment[]> {
  return (await call<{ items: GatewayPayment[] }>('GET', `/orders/${encodeURIComponent(orderId)}/payments`)).items
}

function signed(secret: string, body: string | Buffer, signature: string): boolean {
  const expected = Buffer.from(createHmac('sha256', secret).update(body).digest('hex'))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

/** What the checkout hands back after a payment. */
export function checkoutSignatureValid(orderId: string, paymentId: string, signature: string): boolean {
  return signed(env().RAZORPAY_KEY_SECRET!, `${orderId}|${paymentId}`, signature)
}

/** Over the raw bytes: re-serialising the JSON would change them. */
export function webhookSignatureValid(raw: Buffer, signature: string): boolean {
  return signed(env().RAZORPAY_WEBHOOK_SECRET!, raw, signature)
}
