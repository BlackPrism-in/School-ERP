/**
 * Reads and writes Excel files in the browser. The file itself never leaves
 * the person's computer: only the rows they choose to save are sent.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { parseCsv, saveFile } from './csv'

/** [line] is the row number Excel shows beside it. */
export type Line = { line: number; cells: string[] }
export type Sheet = { name: string; lines: Line[] }

/** Something the person can put right; its message is shown as it is. */
export class SheetError extends Error {}

const MAX_FILE = 5 * 1024 * 1024
const MAX_UNPACKED = 80 * 1024 * 1024

export async function readSheets(file: File): Promise<Sheet[]> {
  if (file.size > MAX_FILE) throw new SheetError('This file is bigger than 5 MB. Copy the rows you need into a new one.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const sheets = bytes[0] === 0x50 && bytes[1] === 0x4b ? readWorkbook(bytes) : [{ name: file.name, lines: numbered(readText(bytes)) }]
  const filled = sheets.filter((s) => s.lines.length)
  if (!filled.length) throw new SheetError('This file is empty.')
  return filled
}

const numbered = (rows: string[][]): Line[] =>
  rows.map((cells, i) => ({ line: i + 1, cells: cells.map((c) => c.trim()) })).filter((l) => l.cells.some(Boolean))

function readText(bytes: Uint8Array): string[][] {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new SheetError('This is an old Excel file, or one with a password. Open it in Excel, choose Save As, pick “Excel Workbook (.xlsx)” and try again.')
  }
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return parseCsv(new TextDecoder('utf-16le').decode(bytes))
  if (bytes.subarray(0, 1000).includes(0)) throw new SheetError('This is not an Excel or CSV file.')
  try {
    return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return parseCsv(new TextDecoder('windows-1252').decode(bytes))
  }
}

// -------------------------------------------------------------- reading

/** By the plain name: some programs write <x:row> for <row>. */
const all = (root: Document | Element, name: string) => Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === name)
const child = (root: Element, name: string) => Array.from(root.children).find((e) => e.localName === name)
/** Text may be in several pieces, one for each colour. Reading aids for Japanese are left out. */
const words = (e: Element) => all(e, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent ?? '').join('')

export function readWorkbook(bytes: Uint8Array): Sheet[] {
  let unpacked = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^xl\/(workbook|sharedStrings|styles|_rels\/workbook|worksheets\/[^/]+)\.xml(\.rels)?$/i.test(f.name)) return false
        unpacked += f.originalSize
        if (unpacked > MAX_UNPACKED) throw new SheetError('This file is too big to read here. Copy the rows you need into a new one.')
        return true
      },
    })
  } catch (e) {
    if (e instanceof SheetError) throw e
    throw new SheetError('This file is damaged and can’t be read. Open it in Excel, save it again and retry.')
  }
  const xml = (path: string) => {
    const f = files[path]
    return f && new DOMParser().parseFromString(strFromU8(f), 'application/xml')
  }
  const book = xml('xl/workbook.xml')
  if (!book) throw new SheetError('This is not an Excel workbook. Save it as “Excel Workbook (.xlsx)” and try again.')

  const shared = all(xml('xl/sharedStrings.xml') ?? book, 'si').map(words)
  const formats = readFormats(xml('xl/styles.xml'))
  const from1904 = ['1', 'true'].includes(all(book, 'workbookPr')[0]?.getAttribute('date1904') ?? '')
  const paths = new Map(all(xml('xl/_rels/workbook.xml.rels') ?? book, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target') ?? '']))

  return all(book, 'sheet').flatMap((s) => {
    const id = Array.from(s.attributes).find((a) => a.name === 'r:id' || (a.localName === 'id' && a.name !== 'sheetId'))?.value
    const target = paths.get(id ?? '') ?? ''
    const doc = xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    return doc ? [{ name: s.getAttribute('name') ?? '', lines: readLines(doc, shared, formats, from1904) }] : []
  })
}

type Format = 'date' | 'percent' | number | undefined

/** How each cell style shows a number: as a date, a percentage, or padded ("007") to so many digits. */
function readFormats(styles: Document | undefined): Format[] {
  if (!styles) return []
  const custom = new Map(all(styles, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']))
  const list = all(styles, 'cellXfs')[0]
  return (list ? all(list, 'xf') : []).map((xf) => {
    const id = Number(xf.getAttribute('numFmtId') ?? 0)
    if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)) return 'date'
    if (id === 9 || id === 10) return 'percent'
    // Without the words, colours and escaped letters that may be in a format.
    const code = (custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\.|_./g, '')
    if (/^0{2,}$/.test(code)) return code.length
    if (code.includes('%')) return 'percent'
    return /[dmyhs]/i.test(code.replace(/general|standard/gi, '')) ? 'date' : undefined
  })
}

function shown(value: string, format: Format, from1904: boolean): string {
  const n = Number(value)
  if (value === '' || !Number.isFinite(n)) return value
  if (format === 'date') {
    const at = new Date(Math.round((n + (from1904 ? 1462 : 0) - 25569) * 86400) * 1000)
    if (!Number.isNaN(at.getTime())) return n < 1 ? at.toISOString().slice(11, 16) : at.toISOString().slice(0, 10)
  }
  // 45.3 is kept in the file as 45.299999999999997.
  const plain = String(Number(n.toPrecision(15)))
  if (format === 'percent') return `${Number((n * 100).toPrecision(12))}%`
  return typeof format === 'number' ? plain.padStart(format, '0') : plain
}

function readLines(doc: Document, shared: string[], formats: Format[], from1904: boolean): Line[] {
  const lines: Line[] = []
  let line = 0
  for (const row of all(doc, 'row')) {
    line = Number(row.getAttribute('r')) || line + 1
    const cells: string[] = []
    let col = -1
    for (const c of Array.from(row.children)) {
      if (c.localName !== 'c') continue
      const letters = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0]
      col = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : col + 1
      const type = c.getAttribute('t')
      const raw = child(c, 'v')?.textContent ?? ''
      const inline = child(c, 'is')
      const text =
        type === 's' ? shared[Number(raw)] ?? ''
        : type === 'inlineStr' ? (inline ? words(inline) : '')
        : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE')
        : type === 'str' || type === 'e' ? raw
        : type === 'd' ? raw.slice(0, 10)
        : shown(raw, formats[Number(c.getAttribute('s') ?? 0)], from1904)
      cells[col] = text.replace(/\s+/g, ' ').trim()
    }
    if (cells.some(Boolean)) lines.push({ line, cells: Array.from(cells, (v) => v ?? '') })
  }
  return lines
}

// -------------------------------------------------------------- writing

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
// eslint-disable-next-line no-control-regex
const esc = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const letter = (i: number): string => (i > 25 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

export type Cell = string | number | null
export type NewSheet = {
  name: string
  rows: Cell[][]
  /** The row, counted from 1, with the column names. It stays in view. */
  header?: number
  widths?: number[]
  /** The empty cells are for numbers, so Excel can add them up. */
  numbers?: boolean
  /** Answers to pick from, by column counted from 0. Anything else can still be typed. */
  lists?: Record<number, string[]>
}

/**
 * One sheet. Words are always written as words, so a name starting with "="
 * never runs as a formula and "001" keeps its zeros. So is what is typed into
 * the empty cells, unless they are for [numbers].
 */
export function writeWorkbook(sheet: NewSheet): Uint8Array {
  const rows = sheet.rows.map((cells, r) => {
    const bold = r + 1 === sheet.header
    return `<row r="${r + 1}">${cells.map((v, c) => {
      if (v === null || v === '') return ''
      const at = `r="${letter(c)}${r + 1}"`
      return typeof v === 'number' ? `<c ${at}><v>${v}</v></c>` : `<c ${at} s="${bold ? 1 : 2}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
    }).join('')}</row>`
  })
  const cols = Math.max(sheet.widths?.length ?? 0, ...sheet.rows.map((r) => r.length))
  const width = (i: number) => sheet.widths?.[i] ?? 18
  const top = sheet.header ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.header}" topLeftCell="A${sheet.header + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` : ''
  const file = (body: string) => strToU8(HEAD + body)
  // Each list is a column of a second sheet: Excel takes only short ones written in place.
  const lists = Object.entries(sheet.lists ?? {})
  const longest = Math.max(0, ...lists.map(([, l]) => l.length))
  const answers = Array.from({ length: longest }, (_, r) => `<row r="${r + 1}">${lists.map(([, l], c) => (l[r] ? `<c r="${letter(c)}${r + 1}" t="inlineStr"><is><t>${esc(l[r])}</t></is></c>` : '')).join('')}</row>`).join('')
  const first = (sheet.header ?? 0) + 1
  const last = Math.max(first, sheet.rows.length)
  const picks = lists.map(([c, l], i) => `<dataValidation type="list" allowBlank="1" sqref="${letter(Number(c))}${first}:${letter(Number(c))}${last}"><formula1>Answers!$${letter(i)}$1:$${letter(i)}$${l.length}</formula1></dataValidation>`).join('')
  const second = lists.length > 0
  return zipSync({
    '[Content_Types].xml': file('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + (second ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : '') + '</Types>'),
    '_rels/.rels': file(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': file(`<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${esc(sheet.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/>${second ? '<sheet name="Answers" sheetId="2" r:id="rId3"/>' : ''}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': file(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/>${second ? `<Relationship Id="rId3" Type="${REL}/worksheet" Target="worksheets/sheet2.xml"/>` : ''}</Relationships>`),
    'xl/styles.xml': file(`<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': file(`<worksheet xmlns="${MAIN}">${top}<cols>${Array.from({ length: cols }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${width(i)}" customWidth="1"${sheet.numbers ? '' : ' style="2"'}/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${second ? `<dataValidations count="${lists.length}">${picks}</dataValidations>` : ''}</worksheet>`),
    ...(second ? { 'xl/worksheets/sheet2.xml': file(`<worksheet xmlns="${MAIN}"><sheetData>${answers}</sheetData></worksheet>`) } : {}),
  })
}

export function saveWorkbook(filename: string, sheet: NewSheet) {
  // A name may hold a slash, which no file can.
  saveFile(`${filename.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.xlsx`, writeWorkbook(sheet) as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
