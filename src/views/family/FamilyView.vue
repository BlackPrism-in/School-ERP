<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Check, Phone, Printer } from 'lucide-vue-next'
import { family } from '../../api/endpoints'
import { OUTCOME } from '../../lib/exams'
import { clock, dueLabel, rupees, shortDay, weekdayOf, WEEKDAYS } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import FileLinks from '../../components/FileLinks.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import WeekTable from '../../components/WeekTable.vue'
import FamilyFees from './FamilyFees.vue'
import type { AttendanceStatus, Child } from '../../api/types'

const TABS = { today: 'Today', homework: 'Homework', timetable: 'Timetable', results: 'Results', fees: 'Fees' } as const
type Tab = keyof typeof TABS
const MARK: Record<AttendanceStatus, { text: string; tone: string }> = {
  present: { text: 'Present', tone: 'good' }, late: { text: 'Late', tone: 'warn' }, half_day: { text: 'Half day', tone: 'warn' },
  absent: { text: 'Absent', tone: 'bad' }, leave: { text: 'On leave', tone: '' }, excused: { text: 'Excused', tone: '' },
}

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()

const home = useQuery({ queryKey: ['family', 'children'], queryFn: family.children })
const children = computed(() => home.data.value?.children ?? [])
const child = computed(() => children.value.find((c) => c.studentId === route.query.child) ?? children.value[0])
const childId = computed(() => child.value?.studentId ?? '')
const tab = computed<Tab>(() => (String(route.query.tab) in TABS ? (route.query.tab as Tab) : 'today'))
const go = (to: { child?: string; tab?: Tab }) => router.replace({ query: { child: to.child ?? childId.value, tab: to.tab ?? tab.value } })
const nameOf = (c: Child) => [c.firstName, c.lastName].filter(Boolean).join(' ')
/** Short on the button, unless two children share a first name. */
const shortName = (c: Child) => (children.value.filter((o) => o.firstName === c.firstName).length > 1 ? nameOf(c) : c.firstName)
const classOf = (c: Child) => (c.className ? `${c.className} ${c.sectionName ?? ''}`.trim() : 'No class this year')

const on = (...tabs: Tab[]) => computed(() => Boolean(childId.value) && tabs.includes(tab.value))
const today = useQuery({ queryKey: computed(() => ['family', childId.value, 'today']), queryFn: () => family.today(childId.value), enabled: on('today') })
const homework = useQuery({ queryKey: computed(() => ['family', childId.value, 'homework']), queryFn: () => family.homework(childId.value), enabled: on('homework') })
const week = useQuery({ queryKey: computed(() => ['family', childId.value, 'timetable']), queryFn: () => family.timetable(childId.value), enabled: on('timetable', 'today') })
const results = useQuery({ queryKey: computed(() => ['family', childId.value, 'results']), queryFn: () => family.results(childId.value), enabled: on('results') })

const lessons = computed(() => {
  const w = week.data.value
  return w ? w.data.filter((e) => e.weekday === weekdayOf(w.today)) : []
})
const toDo = computed(() => today.data.value?.homework ?? [])

const seen = useMutation({
  mutationFn: (homeworkId: string) => family.markSeen(childId.value, homeworkId),
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ['family', childId.value] }),
})
</script>

<template>
  <LoadingPanel v-if="home.isPending.value" :rows="4" label="Loading…" />
  <ErrorPanel v-else-if="home.isError.value" :error="home.error.value" @retry="home.refetch()" />
  <template v-else-if="!child">
    <div class="ui-head"><div><h1>My children</h1></div></div>
    <p class="ui-card ui-note">No child is linked to your number yet. Ask the school office to add it.</p>
  </template>
  <template v-else>
    <div v-if="children.length > 1" class="ui-tabs" role="group" aria-label="Choose a child">
      <button v-for="c in children" :key="c.studentId" type="button" :aria-pressed="c.studentId === childId" @click="go({ child: c.studentId })">{{ shortName(c) }}</button>
    </div>
    <div class="ui-head">
      <div>
        <h1>{{ nameOf(child) }}</h1>
        <p>{{ classOf(child) }}<template v-if="child.rollNo">, roll number {{ child.rollNo }}</template></p>
      </div>
      <a v-if="home.data.value?.officePhone" class="ui-btn ui-btn--quiet" :href="`tel:${home.data.value.officePhone.replace(/[^\d+]/g, '')}`"><Phone :size="16" /> Call the office</a>
    </div>
    <div class="ui-tabs" role="group" aria-label="What to see">
      <button v-for="(label, id) in TABS" :key="id" type="button" :aria-pressed="id === tab" @click="go({ tab: id })">{{ label }}</button>
    </div>

    <!-- Today -->
    <template v-if="tab === 'today'">
      <LoadingPanel v-if="today.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="today.isError.value" :error="today.error.value" @retry="today.refetch()" />
      <div v-else-if="today.data.value" class="ui-split">
        <section class="ui-card" aria-labelledby="attendance">
          <div class="ui-card-head">
            <h2 id="attendance">Attendance</h2>
            <span v-if="today.data.value.attendance" class="ui-chip" :class="`ui-chip--${MARK[today.data.value.attendance.status].tone}`">{{ MARK[today.data.value.attendance.status].text }} today</span>
            <span v-else class="ui-chip">Not marked yet today</span>
          </div>
          <ul v-if="today.data.value.week.length" class="ui-rows">
            <li v-for="d in today.data.value.week" :key="d.date"><div>{{ shortDay(d.date) }}</div><span class="ui-chip" :class="`ui-chip--${MARK[d.status].tone}`">{{ MARK[d.status].text }}</span></li>
          </ul>
          <p v-else class="ui-note">Nothing marked this week.</p>
        </section>
        <section class="ui-card" aria-labelledby="to-do">
          <div class="ui-card-head"><h2 id="to-do">Homework to do</h2><button v-if="toDo.length" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="go({ tab: 'homework' })">Open homework</button></div>
          <p v-if="!toDo.length" class="ui-note">Nothing to hand in.</p>
          <ul v-else class="ui-rows">
            <li v-for="h in toDo" :key="h.id"><div><strong>{{ h.title }}</strong><small>{{ h.subjectName }}. {{ dueLabel(h.dueDate, today.data.value.today) }}</small></div><span v-if="!h.seen" class="ui-chip ui-chip--warn">New</span></li>
          </ul>
        </section>
        <section class="ui-card" aria-labelledby="fees-due">
          <div class="ui-card-head"><h2 id="fees-due">Fees</h2><button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="go({ tab: 'fees' })">Open fees</button></div>
          <p v-if="today.data.value.nextDue" class="ui-note"><strong class="big">{{ rupees(today.data.value.totalDue) }}</strong> to pay. <template v-if="today.data.value.totalDue > today.data.value.nextDue.balance">First bill, {{ rupees(today.data.value.nextDue.balance) }}: </template>{{ dueLabel(today.data.value.nextDue.dueDate, today.data.value.today) }}.</p>
          <p v-else class="ui-note">Nothing to pay.</p>
        </section>
        <section v-if="lessons.length" class="ui-card" aria-labelledby="lessons">
          <div class="ui-card-head"><h2 id="lessons">{{ WEEKDAYS[weekdayOf(today.data.value.today) - 1] }}’s classes</h2></div>
          <ul class="ui-rows"><li v-for="l in lessons" :key="l.id"><div><strong>{{ l.subjectName }}</strong><small>{{ clock(l.startTime) }} to {{ clock(l.endTime) }}<template v-if="l.staffName">, {{ l.staffName }}</template></small></div></li></ul>
        </section>
      </div>
    </template>

    <!-- Homework -->
    <template v-else-if="tab === 'homework'">
      <LoadingPanel v-if="homework.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="homework.isError.value" :error="homework.error.value" @retry="homework.refetch()" />
      <section v-else class="ui-card" aria-label="Homework">
        <p v-if="!homework.data.value?.data.length" class="ui-note">No homework in the last two weeks.</p>
        <ul v-else class="ui-rows ui-rows--tall">
          <li v-for="h in homework.data.value.data" :key="h.id">
            <div>
              <strong>{{ h.title }}</strong>
              <small>{{ h.subjectName }}. {{ dueLabel(h.dueDate, homework.data.value.today) }}<template v-if="h.setBy">. Set by {{ h.setBy }}</template></small>
              <p v-if="h.body" class="body">{{ h.body }}</p>
              <FileLinks :files="h.files" />
            </div>
            <span v-if="h.seen" class="ui-chip ui-chip--good"><Check :size="14" /> Seen</span>
            <button v-else type="button" class="ui-btn ui-btn--small" :aria-label="`I have seen ${h.title}`" :disabled="seen.isPending.value" @click="seen.mutate(h.id)">I have seen this</button>
          </li>
        </ul>
      </section>
    </template>

    <!-- Timetable -->
    <template v-else-if="tab === 'timetable'">
      <LoadingPanel v-if="week.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="week.isError.value" :error="week.error.value" @retry="week.refetch()" />
      <section v-else class="ui-card">
        <p v-if="!week.data.value?.data.length" class="ui-note">The school has not added this class’s timetable yet.</p>
        <WeekTable v-else :entries="week.data.value.data" :today="week.data.value.today" :label="`${child.firstName}’s week`">
          <template #default="{ entries }"><template v-if="entries[0]"><strong>{{ entries[0].subjectName }}</strong><br /><small>{{ entries[0].staffName }}</small></template></template>
        </WeekTable>
      </section>
    </template>

    <!-- Results -->
    <template v-else-if="tab === 'results'">
      <LoadingPanel v-if="results.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="results.isError.value" :error="results.error.value" @retry="results.refetch()" />
      <p v-else-if="!results.data.value?.data.length" class="ui-card ui-note">No results have been published yet.</p>
      <div v-else class="ui-stack">
        <section v-for="r in results.data.value.data" :key="r.examId" class="ui-card" :aria-label="r.name">
          <div class="ui-card-head">
            <h2>{{ r.name }}</h2>
            <span v-if="r.outcome" class="ui-chip" :class="r.outcome === 'pass' ? 'ui-chip--good' : 'ui-chip--warn'">{{ OUTCOME[r.outcome] ?? r.outcome }}</span>
          </div>
          <p class="ui-note">{{ r.className }}, {{ r.sessionName }}. {{ r.obtained }} of {{ r.maxMarks }}<template v-if="r.percentage !== null"> ({{ r.percentage }}%)</template><template v-if="r.grade">, grade {{ r.grade }}</template></p>
          <div class="ui-scroll" tabindex="0" role="region" :aria-label="`${r.name} marks`">
            <table class="ui-table">
              <thead><tr><th>Subject</th><th class="num">Marks</th><th class="num">Out of</th><th class="num">To pass</th></tr></thead>
              <tbody><tr v-for="s in r.subjects" :key="s.name"><td>{{ s.name }}</td><td class="num">{{ s.absent ? 'Absent' : s.obtained }}</td><td class="num">{{ s.maxMarks }}</td><td class="num">{{ s.passMarks ?? '—' }}</td></tr></tbody>
            </table>
          </div>
          <div class="ui-actions">
            <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="{ name: 'family-report-card', params: { studentId: childId, examId: r.examId } }"><Printer :size="15" /> Report card</RouterLink>
          </div>
        </section>
      </div>
    </template>

    <FamilyFees v-else :key="childId" :student-id="childId" :child-name="nameOf(child)" :school="home.data.value?.school ?? ''" />
  </template>
</template>

<style scoped>
.body { margin: 6px 0 0; font-size: 0.94rem; line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
.big { display: inline; font-family: var(--font-head); font-size: 1.4rem; color: var(--ink); }
.ui-chip svg { vertical-align: -2px; }
</style>
