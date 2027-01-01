import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv } from './csv'
import { readSheets, readWorkbook, writeWorkbook } from './xlsx'

const file = (content: BlobPart, name = 'list.xlsx') => new File([content], name)

/** A workbook put together the way Excel does, with shared strings and styles. */
function excel(sheet: string, { strings = '', date1904 = false } = {}) {
  const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
  return zipSync({
    'xl/workbook.xml': strToU8(`<workbook ${main}><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets><sheet name="Class 6 &amp; 7" sheetId="1" r:id="rId3"/><sheet name="Chart" sheetId="2" r:id="rId9"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId3" Target="/xl/worksheets/sheet1.xml"/><Relationship Id="rId9" Target="chartsheets/sheet1.xml"/></Relationships>'),
    'xl/styles.xml': strToU8(`<styleSheet ${main}><numFmts><numFmt numFmtId="164" formatCode="dd\\-mmm\\-yyyy"/><numFmt numFmtId="165" formatCode="000"/><numFmt numFmtId="166" formatCode="[Red]#,##0.00&quot; marks&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/><xf numFmtId="9"/></cellXfs></styleSheet>`),
    'xl/sharedStrings.xml': strToU8(`<sst ${main}>${strings}</sst>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet ${main}><sheetData>${sheet}</sheetData></worksheet>`),
  })
}

describe('reading Excel', () => {
  it('reads words, numbers, dates and gaps as Excel shows them', () => {
    const [sheet, ...rest] = readWorkbook(excel(
      `<row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" t="s"><v>1</v></c></row>
       <row r="3"><c r="A3"/></row>
       <row r="5"><c r="A5" s="3"><v>7</v></c><c r="B5" s="1"><v>41835</v></c><c r="C5" s="2"><v>41835.5</v></c><c r="D5"><v>45.299999999999997</v></c><c r="E5"><v>9876543210</v></c><c r="F5" s="4"><v>12</v></c><c r="G5" s="5"><v>0.45</v></c><c r="H5" t="str"><f>A1</f><v>Roy</v></c><c r="I5" t="b"><v>1</v></c><c r="AB5"><v>1</v></c></row>`,
      { strings: '<si><t>Name </t></si><si><r><t>অমিত</t></r><r><t xml:space="preserve"> রায়</t></r><rPh><t>x</t></rPh></si>' },
    ))
    expect(rest).toEqual([])
    expect(sheet!.name).toBe('Class 6 & 7')
    expect(sheet!.lines[0]).toEqual({ line: 2, cells: ['Name', '', 'অমিত রায়'] })
    expect(sheet!.lines[1]!.line).toBe(5)
    expect(sheet!.lines[1]!.cells.slice(0, 9)).toEqual(['007', '2014-07-15', '2014-07-15', '45.3', '9876543210', '12', '45%', 'Roy', 'TRUE'])
    expect(sheet!.lines[1]!.cells[27]).toBe('1')
    expect(sheet!.lines).toHaveLength(2)
  })

  it('reads dates from a Mac’s older calendar', () => {
    const [sheet] = readWorkbook(excel('<row r="1"><c r="A1" s="1"><v>40373</v></c></row>', { date1904: true }))
    expect(sheet!.lines[0]!.cells).toEqual(['2014-07-15'])
  })

  it('reads back what it writes, and never as a formula', () => {
    const [sheet] = readWorkbook(writeWorkbook({ name: 'A/B: list', header: 1, rows: [['Roll', 'Name'], ['001', '=SUM(A1) & <b>"x"</b>'], [], [null, 42.5]] }))
    expect(sheet!.name).toBe('A B  list')
    expect(sheet!.lines).toEqual([
      { line: 1, cells: ['Roll', 'Name'] },
      { line: 2, cells: ['001', '=SUM(A1) & <b>"x"</b>'] },
      { line: 4, cells: ['', '42.5'] },
    ])
  })

  it('says what to do with a file it can’t read', async () => {
    await expect(readSheets(file(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])))).rejects.toThrow('Save As')
    await expect(readSheets(file(new Uint8Array([0x50, 0x4b, 3, 4, 1])))).rejects.toThrow('damaged')
    await expect(readSheets(file(zipSync({ 'word/document.xml': strToU8('<a/>') }) as BlobPart))).rejects.toThrow('not an Excel workbook')
    await expect(readSheets(file(new Uint8Array([0x25, 0x50, 0, 0])))).rejects.toThrow('not an Excel or CSV')
    await expect(readSheets(file(''))).rejects.toThrow('empty')
  })
})

describe('reading CSV', () => {
  it('keeps the row numbers, and splits on whatever the file uses', async () => {
    expect(await readSheets(file('\uFEFFa,b\r\n\r\n"x, ""y""",2\n', 'x.csv'))).toEqual([{ name: 'x.csv', lines: [{ line: 1, cells: ['a', 'b'] }, { line: 3, cells: ['x, "y"', '2'] }] }])
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseCsv('a\tb, c\n1\t2')).toEqual([['a', 'b, c'], ['1', '2']])
    expect(parseCsv(toCsv([['a', 'b"c'], ['1\n2', '']]))).toEqual([['a', 'b"c'], ['1\n2', '']])
  })

  it('reads a file saved without Unicode', async () => {
    const [sheet] = await readSheets(file(new Uint8Array([0x52, 0x65, 0x6e, 0xe9]), 'x.csv'))
    expect(sheet!.lines[0]!.cells).toEqual(['René'])
  })
})
