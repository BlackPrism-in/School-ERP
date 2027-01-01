<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { Download } from 'lucide-vue-next'
import { staffAttendance } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { saveCsv } from '../../lib/csv'
import { plural, shortDay } from '../../lib/format'
import { daysOf, monthName, STAFF_STATUS } from '../../lib/staff-attendance'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import MonthPicker from '../../components/MonthPicker.vue'
import type { StaffMonth } from '../../api/types'

type Row = StaffMonth['data'][number]
const picked = ref('')
const sheet = useQuery({ queryKey: computed(() => ['staff-attendance', 'month', picked.value]), queryFn: () => staffAttendance.month(picked.value || undefined) })
const d = computed(() => sheet.data.value)
const notReady = computed(() => sheet.error.value instanceof ApiError && sheet.error.value.status === 404)

const open = ref<Row | null>(null)
/** The days worth a look: everything but an ordinary day at work. */
const unusual = computed(() => Object.entries(open.value?.days ?? {}).filter(([, s]) => s !== 'present').sort(([a], [b]) => a.localeCompare(b)))

/** The usual register: a name on each row and a column for each day. */
function exportSheet() {
  const s = d.value!
  const days = daysOf(s.month)
  const off = new Set(s.holidays.map((h) => h.date))
  saveCsv(`staff-attendance-${s.month}.csv`, [
    ['Employee number', 'Name', 'Job', ...days.map((x) => Number(x.slice(8))), 'Days worked', 'Present', 'Late', 'Half days', 'Absent', 'On leave', 'Not marked'],
    ...s.data.map((r) => [
      r.employeeNo, r.name, r.designation ?? '',
      ...days.map((x) => (r.days[x] ? STAFF_STATUS[r.days[x]].short : off.has(x) ? 'Holiday' : '')),
      r.worked, r.present, r.late, r.halfDay, r.absent, r.leave, r.missed,
    ]),
    [],
    ['P present, L late, H half day, A absent, Lv on leave. A half day counts as half a day worked.'],
  ])
}
</script>

<template>
  <div>
    <LoadingPanel v-if="sheet.isPending.value" :rows="6" label="Adding up the month…" />
    <p v-else-if="notReady" class="ui-note">This page starts working once the server is updated.</p>
    <ErrorPanel v-else-if="sheet.isError.value" :error="sheet.error.value" @retry="sheet.refetch()" />
    <section v-else-if="d" class="ui-card" aria-labelledby="sheet">
      <div class="ui-card-head">
        <h2 id="sheet">Days worked</h2>
        <MonthPicker :month="d.month" :last="d.today.slice(0, 7)" @pick="picked = $event" />
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="!d.daysMarked" @click="exportSheet"><Download :size="16" /> Open in Excel</button>
      </div>
      <p v-if="!d.daysMarked" class="ui-note">Nobody was marked in {{ monthName(d.month) }}.</p>
      <template v-else>
        <p class="ui-note">{{ plural(d.daysMarked, 'day') }} marked<template v-if="d.holidays.length">, {{ plural(d.holidays.length, 'holiday') }}</template>. A half day counts as half. Choose a name to see which days.</p>
        <div class="ui-scroll" tabindex="0" role="region" aria-label="Days worked by each person">
          <table class="ui-table">
            <thead><tr><th>Name</th><th class="num">Worked</th><th class="num">Present</th><th class="num">Late</th><th class="num">Half days</th><th class="num">Absent</th><th class="num">On leave</th><th class="num">Not marked</th></tr></thead>
            <tbody>
              <tr v-for="r in d.data" :key="r.staffId">
                <td><button type="button" class="name" @click="open = r">{{ r.name }}</button><br /><small>{{ r.designation ?? r.employeeNo }}</small></td>
                <td class="num"><strong>{{ r.worked }}</strong></td>
                <td class="num">{{ r.present }}</td>
                <td class="num">{{ r.late }}</td>
                <td class="num">{{ r.halfDay }}</td>
                <td class="num">{{ r.absent }}</td>
                <td class="num">{{ r.leave }}</td>
                <td class="num"><span :class="{ 'ui-chip ui-chip--warn': r.missed }">{{ r.missed }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>

    <AppDialog v-if="open && d" :title="`${open.name}, ${monthName(d.month)}`" @close="open = null">
      <p class="ui-note">{{ plural(open.worked, 'day') }} worked.</p>
      <p v-if="!unusual.length" class="ui-note">No lateness, leave or absence.</p>
      <ul v-else class="ui-rows">
        <li v-for="[day, status] in unusual" :key="day"><div><strong>{{ shortDay(day) }}</strong></div><span :class="['ui-chip', STAFF_STATUS[status].chip]">{{ STAFF_STATUS[status].label }}</span></li>
      </ul>
    </AppDialog>
  </div>
</template>

<style scoped>
.name { padding: 0; border: 0; background: none; color: var(--indigo); font: 600 0.95rem var(--font-body); text-align: left; cursor: pointer; }
.name:hover { text-decoration: underline; }
.name:focus-visible { outline: 3px solid var(--saffron); outline-offset: 2px; }
</style>
