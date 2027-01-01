export const OUTCOME: Record<string, string> = { pass: 'Passed', fail: 'Did not pass', compartment: 'Compartment', absent: 'Absent' }

/** When a paper that starts at "10:30" and lasts 180 minutes ends: "13:30". */
export function endTime(start: string, minutes: number): string {
  const [h, m] = start.split(':').map(Number)
  const end = (h! * 60 + m! + minutes) % 1440
  return [Math.floor(end / 60), end % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

/** Starting marks, in percent. Every school can change them. */
export const GRADE_SCALES: Record<string, [grade: string, from: number][]> = {
  CBSE: [['A1', 91], ['A2', 81], ['B1', 71], ['B2', 61], ['C1', 51], ['C2', 41], ['D', 33], ['E', 0]],
  'West Bengal board': [['AA', 90], ['A+', 80], ['A', 60], ['B+', 45], ['B', 35], ['C', 25], ['D', 0]],
}
