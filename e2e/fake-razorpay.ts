import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'

/**
 * A stand-in for Razorpay: takes orders, serves a small checkout window, and
 * signs payments with the same test secret the API is started with.
 */
type Order = { amount: number; payment: string | null }
const orders = new Map<string, Order>()
const PORT = Number(process.env.PORT ?? 3211)

const CHECKOUT = `window.Razorpay = class {
  constructor(options) { this.options = options }
  open() {
    const box = document.createElement('div')
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', 'Razorpay')
    box.style.cssText = 'position:fixed;inset:30% 30%;background:#fff;z-index:99;padding:20px'
    const button = (text, act) => {
      const b = document.createElement('button')
      b.textContent = text
      b.onclick = () => { box.remove(); act() }
      box.append(b)
    }
    button('Pay now', async () => {
      const res = await fetch('http://localhost:${PORT}/pay/' + this.options.order_id, { method: 'POST' })
      this.options.handler(await res.json())
    })
    button('Close window', () => this.options.modal.ondismiss())
    document.body.append(box)
  }
}`

createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => (raw += c))
  req.on('end', () => {
    const json = (status: number, body: object) =>
      res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(JSON.stringify(body))
    const [, what, id = '', part] = (req.url ?? '').split('/')
    const order = orders.get(id)

    if (what === 'checkout.js') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(CHECKOUT)
    if (req.method === 'POST' && what === 'orders') {
      const newId = `order_${Date.now().toString(36)}${orders.size}`
      orders.set(newId, { amount: (JSON.parse(raw) as { amount: number }).amount, payment: null })
      return json(200, { id: newId })
    }
    if (what === 'orders' && order && part === 'payments') {
      const items = order.payment ? [{ id: order.payment, order_id: id, amount: order.amount, currency: 'INR', status: 'captured' }] : []
      return json(200, { items })
    }
    if (req.method === 'POST' && what === 'pay' && order) {
      order.payment ??= `pay_${id}`
      const signature = createHmac('sha256', 'e2e-key-secret').update(`${id}|${order.payment}`).digest('hex')
      return json(200, { razorpay_payment_id: order.payment, razorpay_order_id: id, razorpay_signature: signature })
    }
    return json(404, {})
  })
}).listen(PORT)
