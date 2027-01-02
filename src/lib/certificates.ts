import type { CertificateKind } from '../api/types'

export const CERTIFICATE: Record<CertificateKind, string> = { transfer: 'Transfer certificate', bonafide: 'Bonafide certificate' }
export const PROMOTION = { during: 'Left during the school year', yes: 'Yes', no: 'No' } as const

const SMALL = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const DAYS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export const under100 = (n: number) => (n < 20 ? SMALL[n]! : TENS[Math.floor(n / 10)]! + (n % 10 ? `-${SMALL[n % 10]}` : ''))
const dayWord = (d: number) => (d <= 20 ? DAYS[d]! : d === 30 ? 'thirtieth' : `${TENS[Math.floor(d / 10)]}-${DAYS[d % 10]}`)
const yearWords = (y: number) =>
  [y >= 2000 ? 'two thousand' : `${under100(Math.floor(y / 100))} hundred`, under100(y % 100)].filter(Boolean).join(' ')

/** "29 February 2012", from YYYY-MM-DD. */
export function longDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m! - 1]} ${y}`
}

/** A date of birth is written out too, so a figure can't be altered unseen. */
export function dateInWords(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const words = `${dayWord(d!)} ${MONTHS[m! - 1]} ${yearWords(y!)}`
  return words[0]!.toUpperCase() + words.slice(1)
}

/** The part of a picture to keep for a 4:5 portrait. Faces sit high, so what is cut off comes mostly from below. */
export function portraitCrop(width: number, height: number) {
  const w = Math.min(width, (height * 4) / 5)
  const h = (w * 5) / 4
  return { x: (width - w) / 2, y: (height - h) / 4, w, h }
}

/** Crops and shrinks a photo in the browser: a card needs 400 by 500 dots, not a phone's 12 million. */
export async function idPhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file)
  const { x, y, w, h } = portraitCrop(picture.width, picture.height)
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 500
  const pen = canvas.getContext('2d')!
  // A see-through PNG would turn black as a JPG.
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, 400, 500)
  pen.drawImage(picture, x, y, w, h, 0, 0, 400, 500)
  picture.close()
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/jpeg', 0.85))
}
