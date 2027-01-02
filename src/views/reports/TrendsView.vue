<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { Download } from 'lucide-vue-next'
import { reports } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { plural, rupees } from '../../lib/format'
import { attendanceSheet, feeSheet, LATE, moneyTicks, monthName, percentTicks, shortMonth, shortRupees } from '../../lib/trends'
import { saveWorkbook } from '../../lib/xlsx'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import TrendChart from '../../components/TrendChart.vue'

/** The school year so far: money for the office, attendance for the principal. */
const sessionId = ref('')
const query = useQuery({
  queryKey: computed(() => ['reports', 'trends', sessionId.value]),
  queryFn: () => reports.trends(sessionId.value || undefined),
  placeholderData: keepPreviousData,
})
const data = computed(() => query.data.value)
// The website is updated before the server.
const notYet = computed(() => query.error.value instanceof ApiError && query.error.value.status === 404 && !sessionId.value)
const yearId = computed({ get: () => sessionId.value || (data.value?.year.id ?? ''), set: (id: string) => (sessionId.value = id) })
const so = computed(() => (data.value?.year.current ? 'so far this year' : `in ${data.value?.year.name}`))

// Told apart by everyone, and dark enough on white.
const BLUE = '#4453b8'
const ORANGE = '#c56a12'

const fees = computed(() => data.value?.fees ?? null)
const collected = computed(() => (fees.value?.months ?? []).map((m) => ({
  key: m.month, short: shortMonth(m.month), title: monthName(m.month), values: [Number(m.collected)], texts: [rupees(m.collected)],
})))
const due = computed(() => (fees.value?.months ?? []).map((m) => ({
  key: m.month, short: shortMonth(m.month), title: `Fell due in ${monthName(m.month)}`, values: [Number(m.paid), Number(m.unpaid)], texts: [rupees(m.paid), rupees(m.unpaid)],
})))
const most = (values: number[]) => Math.max(0, ...values)
const collectedTicks = computed(() => moneyTicks(most(collected.value.map((p) => p.values[0]!))))
const dueTicks = computed(() => moneyTicks(most(due.value.map((p) => p.values[0]! + p.values[1]!))))
const change = computed(() => {
  const b = fees.value?.before
  if (!b) return ''
  const n = Number(b.difference)
  const when = data.value!.year.current ? `by this day in ${b.name}` : `in ${b.name}`
  return n ? `${rupees(Math.abs(n))} ${n > 0 ? 'more' : 'less'} than ${when}` : `The same as ${when}`
})
const biggest = computed(() => most((fees.value?.unpaid?.parts ?? []).map((p) => Number(p.amount))) || 1)

const attendance = computed(() => data.value?.attendance ?? null)
const inClass = computed(() => (attendance.value?.months ?? []).map((m) => ({
  key: m.month, short: shortMonth(m.month), title: m.days ? `${monthName(m.month)}, ${plural(m.days, 'day')} marked` : monthName(m.month), values: [m.percentage], texts: [m.percentage === null ? 'Not marked' : `${m.percentage}%`],
})))
const classTicks = computed(() => percentTicks(inClass.value.map((p) => p.values[0]!)))
/** The class that needs a look comes first. */
const classes = computed(() => [...(attendance.value?.classes ?? [])].sort((a, b) => (a.percentage ?? 101) - (b.percentage ?? 101)))
const percent = (n: number | null) => (n === null ? 'Not marked' : `${n}%`)

const saveFees = () => saveWorkbook(`Fees by month ${data.value!.year.name}`, feeSheet(data.value!.year.name, fees.value!))
const saveAttendance = () => saveWorkbook(`Attendance ${data.value!.year.name}`, attendanceSheet(data.value!.year.name, attendance.value!))
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Trends</h1>
      <p>{{ data && !data.attendance ? 'How fees are going, month by month.' : 'How fees and attendance are going, month by month.' }}</p>
    </div>
    <label v-if="(data?.years.length ?? 0) > 1" class="year">School year
      <select v-model="yearId" class="ui-select"><option v-for="y in data!.years" :key="y.id" :value="y.id">{{ y.name }}</option></select>
    </label>
  </div>

  <LoadingPanel v-if="query.isPending.value" :rows="6" />
  <p v-else-if="notYet" class="ui-card ui-note">Trends will open here after the next update. Everything else works as before.</p>
  <ErrorPanel v-else-if="query.isError.value" :error="query.error.value" @retry="query.refetch()" />

  <div v-else-if="data" class="ui-stack" :class="{ waiting: query.isPlaceholderData.value }">
    <section v-if="fees" class="ui-card" aria-labelledby="fees">
      <div class="ui-card-head">
        <h2 id="fees">Fees</h2>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" aria-label="Download the fees for Excel" @click="saveFees"><Download :size="16" /> Excel</button>
      </div>
      <dl class="figures">
        <div><dt>Collected {{ so }}</dt><dd>{{ rupees(fees.collected) }}</dd><dd v-if="change" class="aside">{{ change }}</dd></div>
        <template v-if="fees.unpaid">
          <div><dt>Owed today</dt><dd>{{ rupees(fees.unpaid.total) }}</dd><dd class="aside">Older years included</dd></div>
          <div><dt>Already late</dt><dd>{{ rupees(fees.unpaid.late) }}</dd><dd class="aside"><RouterLink to="/app/fees/dues">See who hasn’t paid</RouterLink></dd></div>
        </template>
      </dl>

      <div class="pair">
        <div>
          <h3>Collected each month</h3>
          <TrendChart v-if="Number(fees.collected)" kind="bars" label="Fees collected each month" :series="[{ name: 'collected', color: BLUE }]" :points="collected" :ticks="collectedTicks" :tick-text="shortRupees" />
          <p v-else class="ui-note">No payments {{ so }}.</p>
        </div>
        <div>
          <h3>Fees due each month</h3>
          <TrendChart v-if="dueTicks.length > 1" kind="bars" label="Fees due each month, paid and not paid yet" :series="[{ name: 'Paid', color: BLUE }, { name: 'Not paid yet', color: ORANGE }]" :points="due" :ticks="dueTicks" :tick-text="shortRupees" />
          <p v-else class="ui-note">No fees fell due {{ so }}.</p>
        </div>
      </div>

      <template v-if="fees.unpaid && Number(fees.unpaid.total)">
        <h3>How late it is</h3>
        <ul class="meters">
          <li v-for="p in fees.unpaid.parts" :key="p.late">
            <span>{{ LATE[p.late] }}</span>
            <i aria-hidden="true"><b v-if="Number(p.amount)" :style="{ width: `${(Number(p.amount) / biggest) * 100}%` }" /></i>
            <span class="amount"><strong>{{ rupees(p.amount) }}</strong> <small>{{ plural(p.students, 'student') }}</small></span>
          </li>
        </ul>
      </template>

      <details>
        <summary>See the months as a table</summary>
        <div class="ui-scroll" tabindex="0" role="region" aria-label="Fees by month">
          <table class="ui-table">
            <thead><tr><th>Month</th><th class="num">Collected</th><th class="num">Payments</th><th class="num">Fell due</th><th class="num">Paid of that</th><th class="num">Not paid yet</th></tr></thead>
            <tbody><tr v-for="m in fees.months" :key="m.month"><td>{{ monthName(m.month) }}</td><td class="num">{{ rupees(m.collected) }}</td><td class="num">{{ m.payments }}</td><td class="num">{{ rupees(m.due) }}</td><td class="num">{{ rupees(m.paid) }}</td><td class="num">{{ rupees(m.unpaid) }}</td></tr></tbody>
          </table>
        </div>
      </details>
    </section>

    <section v-if="attendance" class="ui-card" aria-labelledby="attendance">
      <div class="ui-card-head">
        <h2 id="attendance">Attendance</h2>
        <button v-if="classes.length" type="button" class="ui-btn ui-btn--quiet ui-btn--small" aria-label="Download the attendance for Excel" @click="saveAttendance"><Download :size="16" /> Excel</button>
      </div>
      <p v-if="!classes.length" class="ui-note">No register has been marked {{ so }}.</p>
      <template v-else>
        <dl class="figures">
          <div><dt>In class {{ so }}</dt><dd>{{ percent(attendance.percentage) }}</dd></div>
          <div v-if="data.year.current"><dt>In the last 30 days</dt><dd>{{ percent(attendance.recent) }}</dd></div>
          <div><dt>Students under {{ attendance.low.below }}%</dt><dd>{{ attendance.low.students }}</dd><dd class="aside">of {{ attendance.low.of }}</dd></div>
        </dl>
        <div class="pair">
          <div>
            <h3>In class each month</h3>
            <TrendChart kind="line" label="Students in class each month, in percent" :series="[{ name: 'present', color: BLUE }]" :points="inClass" :ticks="classTicks" :tick-text="(n) => `${n}%`" />
            <p class="ui-note under">{{ classTicks[0] ? `The scale starts at ${classTicks[0]}%. ` : '' }}A half day counts as half. Leave is not counted.</p>
          </div>
          <div>
            <h3>Class by class, lowest first</h3>
            <div class="ui-scroll classes" tabindex="0" role="region" aria-label="Attendance by class">
              <table class="ui-table">
                <thead><tr><th>Class</th><th class="num">{{ data.year.current ? 'This year' : 'Year' }}</th><th v-if="data.year.current" class="num">Last 30 days</th><th class="num">Under {{ attendance.low.below }}%</th></tr></thead>
                <tbody><tr v-for="c in classes" :key="c.sectionId"><td>{{ c.name }}</td><td class="num">{{ percent(c.percentage) }}</td><td v-if="data.year.current" class="num">{{ percent(c.recent) }}</td><td class="num">{{ c.low }} of {{ c.students }}</td></tr></tbody>
              </table>
            </div>
          </div>
        </div>
        <details>
          <summary>See the months as a table</summary>
          <div class="ui-scroll" tabindex="0" role="region" aria-label="Attendance by month">
            <table class="ui-table">
              <thead><tr><th>Month</th><th class="num">In class</th><th class="num">Days marked</th></tr></thead>
              <tbody><tr v-for="m in attendance.months" :key="m.month"><td>{{ monthName(m.month) }}</td><td class="num">{{ percent(m.percentage) }}</td><td class="num">{{ m.days }}</td></tr></tbody>
            </table>
          </div>
        </details>
      </template>
    </section>
  </div>
</template>

<style scoped>
.year { display: grid; gap: 6px; font-weight: 600; font-size: 0.9rem; }
.waiting { opacity: 0.55; }
.figures { display: flex; flex-wrap: wrap; gap: 18px 48px; margin: 4px 0 0; }
.figures dt { color: var(--slate); font-size: 0.95rem; }
.figures dd { margin: 2px 0 0; font: 700 1.9rem/1.15 var(--font-head); color: var(--ink); }
.figures dd.aside { font: 400 0.9rem/1.5 var(--font-body); color: var(--slate); }
.figures a { color: var(--indigo); font-weight: 600; }
h3 { margin: 30px 0 14px; font: 700 1.05rem/1.3 var(--font-head); color: var(--ink); }
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(400px, 100%), 1fr)); gap: 0 44px; }
.pair > div { min-width: 0; }
.under { margin-top: 12px; }
.meters { margin: 0; padding: 0; list-style: none; display: grid; gap: 12px; }
.meters li { display: grid; grid-template-columns: 190px 1fr 210px; align-items: center; gap: 16px; }
.meters i { height: 10px; border-radius: 5px; background: #e4e7f6; overflow: hidden; }
.meters b { display: block; min-width: 3px; height: 100%; border-radius: 5px; background: #4453b8; }
.meters small { color: var(--slate); font-size: 0.88rem; }
.classes { max-height: 290px; overflow-y: auto; }
details { margin-top: 26px; }
summary { color: var(--indigo); font-weight: 600; cursor: pointer; }
details > div { margin-top: 12px; }
.classes td:first-child { white-space: nowrap; }
@media (max-width: 700px) { .classes :is(th, td) { padding-left: 6px; padding-right: 6px; font-size: 0.85rem; } .meters li { grid-template-columns: 1fr auto; gap: 6px 12px; } .meters i { grid-row: 2; grid-column: 1 / -1; } .figures { gap: 16px 32px; } }
</style>
