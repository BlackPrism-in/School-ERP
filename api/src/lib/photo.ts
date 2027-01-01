/**
 * Phones hide the place, time and owner of a photo inside the file. A photo a
 * teacher takes at home must not tell every family where that is, so the
 * hidden parts are cut out. The picture itself is copied byte for byte.
 */
export function withoutHiddenData(photo: Buffer, type: 'image/jpeg' | 'image/png'): Buffer | null {
  try {
    return type === 'image/jpeg' ? cleanJpeg(photo) : cleanPng(photo)
  } catch {
    return null // Cut short or damaged.
  }
}

function cleanJpeg(b: Buffer): Buffer {
  const head: Buffer[] = [b.subarray(0, 2)]
  const rest: Buffer[] = []
  let turn = 1
  let at = 2
  for (;;) {
    while (b.readUInt8(at) === 0xff && b.readUInt8(at + 1) === 0xff) at++ // Padding.
    if (b.readUInt8(at) !== 0xff) throw new Error('not a marker')
    const marker = b.readUInt8(at + 1)
    if (marker === 0xd9) break // End of the picture. Whatever follows is dropped.
    const end = at + 2 + b.readUInt16BE(at + 2)
    if (end > b.length) throw new Error('cut short')
    const body = b.subarray(at + 4, end)
    if (marker === 0xe1 && body.subarray(0, 6).toString('latin1') === 'Exif\0\0') turn = rotation(body.subarray(6)) ?? turn
    // The plain header, if there is one, has to come first.
    if (marker === 0xe0 && body.subarray(0, 5).toString('latin1') === 'JFIF\0') head.push(b.subarray(at, end))
    else if (keepsPictureRight(marker, body)) rest.push(b.subarray(at, end))
    at = end
    if (marker === 0xda) {
      // Picture data runs until a marker that is neither stuffing nor a restart.
      const from = at
      while (!(b.readUInt8(at) === 0xff && ![0x00, 0xff].includes(b.readUInt8(at + 1)) && (b.readUInt8(at + 1) & 0xf8) !== 0xd0)) at++
      rest.push(b.subarray(from, at))
    }
  }
  // Phones store pictures sideways and note which way is up; that note stays.
  if (turn !== 1) head.push(rotationOnly(turn))
  return Buffer.concat([...head, ...rest, Buffer.from([0xff, 0xd9])])
}

/** All but app data and comments, except the two kinds that carry colour. */
function keepsPictureRight(marker: number, body: Buffer): boolean {
  if (marker === 0xe2) return body.subarray(0, 12).toString('latin1') === 'ICC_PROFILE\0'
  if (marker === 0xee) return body.subarray(0, 5).toString('latin1') === 'Adobe'
  return marker !== 0xfe && !(marker >= 0xe0 && marker <= 0xef)
}

function rotation(tiff: Buffer): number | null {
  try {
    const little = tiff.subarray(0, 2).toString('latin1') === 'II'
    const u16 = (i: number) => (little ? tiff.readUInt16LE(i) : tiff.readUInt16BE(i))
    const start = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
    for (let i = 0; i < u16(start); i++) {
      const entry = start + 2 + i * 12
      const value = u16(entry + 8)
      if (u16(entry) === 0x0112) return value >= 1 && value <= 8 ? value : null
    }
  } catch {
    // Damaged notes are as good as none.
  }
  return null
}

const rotationOnly = (turn: number) =>
  Buffer.concat([
    Buffer.from([0xff, 0xe1, 0x00, 0x22]),
    Buffer.from('Exif\0\0MM\0*', 'latin1'),
    // One note: tag 0x0112, a short, one of them.
    Buffer.from([0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]),
  ])

const PNG_NOTES = ['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']

function cleanPng(b: Buffer): Buffer {
  const out = [b.subarray(0, 8)]
  for (let at = 8; ; ) {
    const end = at + 12 + b.readUInt32BE(at)
    if (end > b.length) throw new Error('cut short')
    const kind = b.subarray(at + 4, at + 8).toString('latin1')
    if (!PNG_NOTES.includes(kind)) out.push(b.subarray(at, end))
    if (kind === 'IEND') return Buffer.concat(out)
    at = end
  }
}
