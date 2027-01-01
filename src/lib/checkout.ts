import type { PaymentOrder } from '../api/types'

/** Razorpay's own payment window. Its script is fetched only when a parent presses Pay. */
const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js'

type Answer = { razorpay_payment_id: string; razorpay_signature: string }
type Checkout = new (options: {
  key: string
  order_id: string
  amount: number
  currency: 'INR'
  name: string
  description: string
  theme: { color: string }
  handler: (answer: Answer) => void
  modal: { ondismiss: () => void; confirm_close: boolean }
}) => { open: () => void }

declare global {
  interface Window { Razorpay?: Checkout }
}

async function load(): Promise<Checkout> {
  if (!window.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SCRIPT
      script.onload = () => resolve()
      script.onerror = () => { script.remove(); reject(new Error('blocked')) }
      document.head.append(script)
    })
  }
  if (!window.Razorpay) throw new Error('blocked')
  return window.Razorpay
}

/** Resolves with Razorpay's signed answer, or null when the parent closes the window. */
export async function openCheckout(order: PaymentOrder, school: string, description: string) {
  const Razorpay = await load()
  return new Promise<{ paymentId: string; signature: string } | null>((resolve) => {
    new Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.totalPaise,
      currency: 'INR',
      name: school,
      description,
      theme: { color: '#2e3a8c' },
      handler: (a) => resolve({ paymentId: a.razorpay_payment_id, signature: a.razorpay_signature }),
      modal: { ondismiss: () => resolve(null), confirm_close: true },
    }).open()
  })
}
