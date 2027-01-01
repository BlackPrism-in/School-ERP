import { describe, expect, it } from 'vitest'
import { withoutHiddenData } from '../src/lib/photo.js'

const seg = (marker: number, body: Buffer) => {
  const size = Buffer.alloc(2)
  size.writeUInt16BE(body.length + 2)
  return Buffer.concat([Buffer.from([0xff, marker]), size, body])
}
const text = (s: string) => Buffer.from(s, 'latin1')
/** Exif as a phone writes it: one rotation note, then the place. */
const exif = (turn: number, little = false) => {
  const t = Buffer.alloc(26)
  t.write(little ? 'II' : 'MM', 0, 'latin1')
  const u16 = (v: number, i: number) => (little ? t.writeUInt16LE(v, i) : t.writeUInt16BE(v, i))
  const u32 = (v: number, i: number) => (little ? t.writeUInt32LE(v, i) : t.writeUInt32BE(v, i))
  u16(42, 2); u32(8, 4); u16(1, 8); u16(0x0112, 10); u16(3, 12); u32(1, 14); u16(turn, 18)
  return seg(0xe1, Buffer.concat([text('Exif\0\0'), t, text('GPS 26.7271 88.3953')]))
}
const SOI = Buffer.from([0xff, 0xd8])
const EOI = Buffer.from([0xff, 0xd9])
const header = seg(0xe0, text('JFIF\0'))
const colour = seg(0xe2, text('ICC_PROFILE\0colour'))
const table = seg(0xdb, Buffer.alloc(8, 7))
// Stuffed 0xff and a restart marker are picture data, not the end of it.
const scan = Buffer.concat([seg(0xda, Buffer.alloc(4, 1)), Buffer.from([1, 0xff, 0x00, 2, 0xff, 0xd3, 3])])
const jpeg = (...parts: Buffer[]) => Buffer.concat([SOI, ...parts, colour, table, scan, scan, EOI])

const chunk = (kind: string, body: string) => {
  const size = Buffer.alloc(4)
  size.writeUInt32BE(body.length)
  return Buffer.concat([size, text(kind), text(body), Buffer.alloc(4)])
}
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

describe('hidden data in photos', () => {
  it('cuts the place, owner and comments out of a JPEG and keeps the picture', () => {
    const photo = Buffer.concat([
      jpeg(header, exif(1), seg(0xe1, text('http://ns.adobe.com/xap GPS')), seg(0xe2, text('MPF\0GPS')), seg(0xfe, text('owner'))),
      text('a second photo with GPS'),
    ])
    expect(withoutHiddenData(photo, 'image/jpeg')!.equals(jpeg(header))).toBe(true)
  })

  it.each([false, true])('keeps which way is up (little-endian: %s)', (little) => {
    const clean = withoutHiddenData(jpeg(exif(6, little)), 'image/jpeg')!
    expect(clean.includes('GPS')).toBe(false)
    expect(clean.equals(jpeg(exif(6)))).toBe(false)
    // Cleaning again reads the note back and changes nothing.
    expect(withoutHiddenData(clean, 'image/jpeg')!.equals(clean)).toBe(true)
    expect(clean.subarray(2, 4)).toEqual(Buffer.from([0xff, 0xe1]))
    expect(clean[31]).toBe(6)
  })

  it('cuts notes out of a PNG', () => {
    const picture = [chunk('IHDR', 'size'), chunk('IDAT', 'picture')]
    const photo = Buffer.concat([SIGNATURE, ...picture, chunk('eXIf', 'GPS'), chunk('tEXt', 'owner'), chunk('IEND', ''), text('GPS')])
    expect(withoutHiddenData(photo, 'image/png')!.equals(Buffer.concat([SIGNATURE, ...picture, chunk('IEND', '')]))).toBe(true)
  })

  it('refuses a photo that was cut short', () => {
    expect(withoutHiddenData(jpeg().subarray(0, -6), 'image/jpeg')).toBeNull()
    expect(withoutHiddenData(Buffer.concat([SIGNATURE, chunk('IHDR', 'size')]), 'image/png')).toBeNull()
  })
})
