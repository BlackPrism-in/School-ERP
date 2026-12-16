/**
 * Indian mobile numbers, stored as +91XXXXXXXXXX.
 *
 * Accepts what people actually type: "98765 43210", "098765-43210",
 * "+91 98765 43210", "919876543210". Returns null for anything that is not a
 * 10-digit Indian mobile number (first digit 6–9).
 */
export function normalizeIndianMobile(input: string): string | null {
  let digits = input.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (!/^[6-9]\d{9}$/.test(digits)) return null
  return `+91${digits}`
}

/** Last ten digits, for matching numbers saved before normalisation. */
export function lastTen(e164: string): string {
  return e164.replace(/\D/g, '').slice(-10)
}
