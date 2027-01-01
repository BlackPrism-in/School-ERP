<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { CheckCheck } from 'lucide-vue-next'
import { staffAttendance } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { can } from '../../session'
import { fullDay, plural, problemText } from '../../lib/format'
import { shownMark, STAFF_STATUS, STAFF_STATUSES, toSave, type Draft } from '../../lib/staff-attendance'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { StaffMark, StaffStatus } from '../../api/types'

const queryClient = useQueryClient()
// Opens on the school's own day, which the server knows and this device may not.
const picked = ref('')
const day = useQuery({ queryKey: computed(() => ['staff-attendance', 'day', picked.value]), queryFn: () => staffAttendance.day(picked.value || undefined) })
const d = computed(() => day.data.value)
const today = ref('')
const date = computed(() => d.value?.date ?? picked.value)
const notReady = computed(() => day.error.value instanceof ApiError && day.error.value.status === 404)

/** Marks not saved yet, by day, so looking at another day loses none. */
const drafts = ref<Record<string, Record<string, Draft>>>({})
const here = computed(() => drafts.value[date.value] ?? {})
const mark = (row: StaffMark) => shownMark(row, here.value[row.staffId])
function change(row: StaffMark, over: Partial<Draft>) {
  done.value = null
  problem.value = ''
  drafts.value = { ...drafts.value, [date.value]: { ...here.value, [row.staffId]: { ...mark(row), ...over } } }
}
// Tapping the chosen mark again takes it back.
const tap = (row: StaffMark, status: StaffStatus) => change(row, { status: mark(row).status === status ? null : status })

const left = computed(() => d.value?.data.filter((r) => !mark(r).status) ?? [])
function restPresent() {
  for (const row of left.value) change(row, { status: 'present' })
}
const counts = computed(() => {
  const n = {} as Record<StaffStatus, number>
  for (const r of d.value?.data ?? []) { const s = mark(r).status; if (s) n[s] = (n[s] ?? 0) + 1 }
  return STAFF_STATUSES.filter((s) => n[s]).map((s) => ({ status: s, n: n[s] }))
})

const changed = computed(() => (d.value ? toSave(d.value, here.value) : []))
/** An old mark changes only with a reason. */
const asksWhy = (row: StaffMark) => row.needsReason && mark(row).status !== row.status
const missingWhy = computed(() => changed.value.some(({ row, entry }) => asksWhy(row) && (entry.note ?? '').length < 3))
const noteLabel = (row: StaffMark) => (asksWhy(row) ? 'Why does this change?' : 'Note (they can see it)')

const problem = ref('')
const done = ref<{ date: string; coverPeriods: number } | null>(null)
const save = useMutation({
  mutationFn: (v: { date: string; entries: ReturnType<typeof toSave>[number]['entry'][] }) => staffAttendance.save(v),
  onSuccess: async ({ coverPeriods }, v) => {
    await queryClient.invalidateQueries({ queryKey: ['staff-attendance'] })
    const { [v.date]: _saved, ...rest } = drafts.value
    drafts.value = rest
    done.value = { date: v.date, coverPeriods }
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    void queryClient.invalidateQueries({ queryKey: ['timetable'] })
  },
  onError: (e) => (problem.value = problemText(e)),
})
function pick(value: string) {
  if (d.value) today.value = d.value.today
  done.value = null
  problem.value = ''
  picked.value = value
}
</script>

<template>
  <div class="ui-stack">
    <form class="pick" @submit.prevent>
      <label class="ui-field">Day<input :value="date" type="date" :max="d?.today ?? today" required @change="pick(($event.target as HTMLInputElement).value)" /></label>
      <button v-if="d && d.date !== d.today" type="button" class="ui-btn ui-btn--quiet" @click="pick('')">Today</button>
    </form>

    <LoadingPanel v-if="day.isPending.value" :rows="6" label="Loading the staff register…" />
    <p v-else-if="notReady" class="ui-note">This page starts working once the server is updated.</p>
    <ErrorPanel v-else-if="day.isError.value" :error="day.error.value" @retry="day.refetch()" />
    <p v-else-if="d?.holiday" class="ui-card ui-note">Holiday for staff: {{ d.holiday }}. Nobody to mark.</p>
    <p v-else-if="!d?.data.length" class="ui-card ui-note">No staff on this day. <RouterLink to="/app/staff">Add staff</RouterLink></p>

    <section v-else class="ui-card" aria-labelledby="register">
      <div class="ui-card-head">
        <h2 id="register">{{ fullDay(d.date) }}</h2>
        <span v-for="c in counts" :key="c.status" :class="['ui-chip', STAFF_STATUS[c.status].chip]">{{ STAFF_STATUS[c.status].label }} {{ c.n }}</span>
        <button v-if="left.length" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="restPresent"><CheckCheck :size="16" /> Mark the rest present</button>
      </div>

      <ul class="ui-rows ui-rows--tall">
        <li v-for="row in d.data" :key="row.staffId">
          <div>
            <strong>{{ row.name }}</strong>
            <small>{{ row.designation ?? row.employeeNo }}<template v-if="row.onLeave">. Leave approved for this day</template></small>
          </div>
          <div class="marks" role="group" :aria-label="`Attendance for ${row.name}`">
            <button v-for="s in STAFF_STATUSES" :key="s" type="button" :class="['mark', s]" :aria-pressed="mark(row).status === s" @click="tap(row, s)">{{ STAFF_STATUS[s].label }}</button>
          </div>
          <div v-if="mark(row).status && (mark(row).status !== 'present' || mark(row).note || asksWhy(row))" class="more">
            <label v-if="mark(row).status === 'late' || mark(row).status === 'half_day'" class="ui-field time">Arrived
              <input type="time" :value="mark(row).checkIn ?? ''" :aria-label="`Time ${row.name} arrived`" @change="change(row, { checkIn: ($event.target as HTMLInputElement).value || null })" />
            </label>
            <label v-if="mark(row).status === 'half_day'" class="ui-field time">Left
              <input type="time" :value="mark(row).checkOut ?? ''" :aria-label="`Time ${row.name} left`" @change="change(row, { checkOut: ($event.target as HTMLInputElement).value || null })" />
            </label>
            <label class="ui-field note">{{ noteLabel(row) }}
              <input :value="mark(row).note ?? ''" maxlength="300" :aria-label="`${noteLabel(row)}, ${row.name}`" :required="asksWhy(row)" @input="change(row, { note: ($event.target as HTMLInputElement).value })" />
            </label>
          </div>
        </li>
      </ul>

      <div class="save">
        <div>
          <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
          <p v-else-if="done && done.date === d.date" class="ui-done" role="status">
            Saved.
            <template v-if="done.coverPeriods">{{ plural(done.coverPeriods, 'period') }} today {{ done.coverPeriods === 1 ? 'has' : 'have' }} no teacher.
              <RouterLink v-if="can('settings.manage')" :to="{ path: '/app/timetable', query: { tab: 'cover', date: d.date } }">Arrange cover</RouterLink></template>
          </p>
          <p v-else-if="missingWhy" class="ui-note">Marked more than {{ d.editWindowHours }} hours ago: say why it changes.</p>
          <p v-else-if="changed.length" class="ui-note">{{ plural(changed.length, 'mark') }} not saved yet<template v-if="left.length">, {{ left.length }} still to mark</template>.</p>
          <p v-else-if="left.length" class="ui-note">{{ left.length }} still to mark.</p>
          <p v-else class="ui-note">Everyone is marked.</p>
        </div>
        <button type="button" class="ui-btn" :disabled="!changed.length || missingWhy || save.isPending.value" @click="save.mutate({ date: d.date, entries: changed.map((c) => c.entry) })">
          {{ save.isPending.value ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; }
.pick .ui-field { flex: 0 1 220px; }
.marks { display: flex; flex-wrap: wrap; gap: 6px; }
.mark { padding: 8px 14px; min-height: 42px; border: 1px solid #c3cada; border-radius: 999px; background: #fff; color: var(--ink); font: 600 0.9rem var(--font-body); cursor: pointer; }
.mark:hover { background: var(--indigo-50); }
.mark:focus-visible { outline: 3px solid var(--saffron); outline-offset: 2px; }
.mark[aria-pressed='true'] { border-color: transparent; color: #fff; background: var(--indigo); }
.mark.present[aria-pressed='true'] { background: #166534; }
.mark.late[aria-pressed='true'], .mark.half_day[aria-pressed='true'] { background: #8a4206; }
.mark.absent[aria-pressed='true'] { background: #b42318; }
.more { display: flex; flex-wrap: wrap; gap: 12px; flex-basis: 100%; }
.more .time { flex: 0 1 150px; }
.more .note { flex: 1 1 240px; }
.save { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; margin: 8px -22px -22px; padding: 14px 22px; border-top: 1px solid var(--line); border-radius: 0 0 20px 20px; background: #fff; }
.save > div { flex: 1; min-width: min(220px, 100%); }
.save p { margin: 0; }
@media (max-width: 600px) { .mark { padding: 8px 12px; } .save .ui-btn { width: 100%; } }
</style>
