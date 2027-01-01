import { describe, expect, it } from 'vitest'
import { endTime, GRADE_SCALES } from './exams'

describe('endTime', () => {
  it.each([['10:30', 180, '13:30'], ['09:05', 55, '10:00'], ['23:30', 60, '00:30']])('%s plus %i minutes', (start, minutes, end) => {
    expect(endTime(start, minutes)).toBe(end)
  })
})

it('every ready-made grade scale runs downwards to 0', () => {
  for (const scale of Object.values(GRADE_SCALES)) {
    const marks = scale.map(([, from]) => from)
    expect(marks).toEqual([...new Set(marks)].sort((a, b) => b - a))
    expect(marks.at(-1)).toBe(0)
  }
})
