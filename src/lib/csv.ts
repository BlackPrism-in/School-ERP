/** Saves rows as a file Excel opens correctly, Bengali and Hindi names included. */

// A cell starting with one of these is a formula to Excel. A name typed by
// someone else must never run as one.
const cell = (value: unknown) => {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

export const toCsv = (rows: unknown[][]) => '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')

/** Hands a file to the person, as if they had downloaded it. */
export function saveFile(filename: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export const saveCsv = (filename: string, rows: unknown[][]) => saveFile(filename, toCsv(rows), 'text/csv;charset=utf-8')

/** Every record, blank ones too, so the positions match the file. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '')
  const first = src.slice(0, (src.indexOf('\n') + 1 || src.length + 1) - 1)
  // Excel writes semicolons in some countries, and tabs when copied.
  const split = ['\t', ',', ';'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a))
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i]!
    if (quoted) {
      if (c !== '"') field += c
      else if (src[i + 1] === '"') { field += '"'; i += 1 }
      else quoted = false
    } else if (c === '"' && field === '') quoted = true
    else if (c === split) { row.push(field); field = '' }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = '' }
    else if (c !== '\r') field += c
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row) }
  return rows
}
