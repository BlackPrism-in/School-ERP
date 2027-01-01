<script setup lang="ts" generic="T extends { weekday: number; periodId?: string; periodName: string; startTime: string; endTime: string }">
import { computed } from 'vue'
import { WEEKDAYS, clock, weekdayOf } from '../lib/format'

/** One week, periods down the side. The slot draws a box; an empty box gets no entry. */
const props = defineProps<{ entries: T[]; periods?: { id: string; name: string; startTime: string; endTime: string }[]; today: string; label: string }>()

const days = computed(() => [1, 2, 3, 4, 5, 6, ...(props.entries.some((e) => e.weekday === 7) ? [7] : [])])
const rows = computed(() => {
  const all = (props.periods ?? props.entries.map((e) => ({ id: e.periodId ?? '', name: e.periodName, startTime: e.startTime, endTime: e.endTime })))
    .map((p) => ({ ...p, startTime: p.startTime.slice(0, 5), endTime: p.endTime.slice(0, 5) }))
  return [...new Map(all.map((p) => [p.startTime, p])).values()].sort((a, b) => a.startTime.localeCompare(b.startTime))
})
const at = (weekday: number, startTime: string) => props.entries.filter((e) => e.weekday === weekday && e.startTime.slice(0, 5) === startTime)
const now = computed(() => (props.today ? weekdayOf(props.today) : 0))
</script>

<template>
  <div class="ui-scroll" tabindex="0" role="region" :aria-label="label">
    <table class="ui-table week">
      <thead>
        <tr><th>Period</th><th v-for="d in days" :key="d" :class="{ now: d === now }">{{ WEEKDAYS[d - 1] }}<span v-if="d === now" class="ui-sr"> (today)</span></th></tr>
      </thead>
      <tbody>
        <tr v-for="p in rows" :key="p.startTime">
          <th scope="row">{{ p.name }}<small>{{ clock(p.startTime) }} to {{ clock(p.endTime) }}</small></th>
          <td v-for="d in days" :key="d" :class="{ now: d === now }"><slot :entries="at(d, p.startTime)" :weekday="d" :period="p" /></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.week { min-width: 820px; table-layout: fixed; }
.week th[scope='row'] { border-top: 1px solid var(--line); color: var(--ink); vertical-align: top; }
.week th small { display: block; font-weight: 400; font-size: 0.8rem; }
.now { background: var(--indigo-50); }
th.now { color: var(--indigo) !important; }
</style>
