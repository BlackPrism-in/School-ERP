import { describe, expect, it } from 'vitest'
import { dateInWords, longDay, portraitCrop } from './certificates'

describe('dates on a certificate', () => {
  it('writes them out in full', () => {
    expect(longDay('2012-02-29')).toBe('29 February 2012')
    expect(dateInWords('2012-02-29')).toBe('Twenty-ninth February two thousand twelve')
    expect(dateInWords('2000-12-31')).toBe('Thirty-first December two thousand')
    expect(dateInWords('1998-06-30')).toBe('Thirtieth June nineteen hundred ninety-eight')
    expect(dateInWords('2015-08-20')).toBe('Twentieth August two thousand fifteen')
    expect(dateInWords('2021-01-12')).toBe('Twelfth January two thousand twenty-one')
  })
})

describe('portraitCrop', () => {
  it('keeps the middle of a wide photo and the upper part of a tall one', () => {
    expect(portraitCrop(1000, 500)).toEqual({ x: 300, y: 0, w: 400, h: 500 })
    expect(portraitCrop(400, 900)).toEqual({ x: 0, y: 100, w: 400, h: 500 })
  })
})
