<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, Printer } from 'lucide-vue-next'
import { exams, family } from '../../api/endpoints'
import { clock, fullDay, plural, shortDay } from '../../lib/format'
import { OUTCOME, endTime } from '../../lib/exams'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { CardStudent, ExamCards } from '../../api/types'

/**
 * Report cards and admit cards, laid out for A4. The browser prints them or
 * saves them as a PDF, so names in Bengali and Hindi come out right.
 */
const route = useRoute()
const ofFamily = computed(() => route.name === 'family-report-card')
const admit = computed(() => route.params.kind === 'admit')
const examId = computed(() => String(route.params.examId))
const title = computed(() => (admit.value ? 'Admit cards' : ofFamily.value ? 'Report card' : 'Report cards'))
const back = computed(() =>
  ofFamily.value ? { path: '/app/family', query: { child: String(route.params.studentId), tab: 'results' } } : `/app/exams/${examId.value}`)

const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['exams', examId.value, 'cards', route.params.kind ?? 'family', route.params.studentId ?? '']),
  queryFn: (): Promise<ExamCards> =>
    ofFamily.value ? family.reportCard(String(route.params.studentId), examId.value) : exams.cards(examId.value, admit.value ? 'admit' : 'report'),
})

const section = ref('')
const student = ref(String(route.query.student ?? ''))
const showRank = ref(true)
const sections = computed(() => [...new Set(data.value?.students.map((s) => s.sectionName))])
const inSection = computed(() => (data.value?.students ?? []).filter((s) => !section.value || s.sectionName === section.value))
const shown = computed(() => inSection.value.filter((s) => !student.value || s.enrolmentId === student.value))
const undated = computed(() => (admit.value ? (data.value?.papers.filter((p) => !p.date).length ?? 0) : 0))

/** Theory, practical and objective columns, only where a paper is split into parts. */
const PARTS = [['theory', 'Theory'], ['practical', 'Practical'], ['objective', 'Objective']] as const
const parts = computed(() => {
  const used = PARTS.filter(([k]) => data.value?.papers.some((p) => p[`${k}Max`] > 0))
  return used.length > 1 ? used : []
})
const markOf = (s: CardStudent, paperId: string) => s.marks?.find((m) => m.paperId === paperId)
const missed = (s: CardStudent) => s.marks?.filter((m) => m.absent).length ?? 0
const outcome = (s: CardStudent) => {
  const words = OUTCOME[s.result!.outcome] ?? s.result!.outcome
  return s.result!.outcome !== 'absent' && missed(s) ? `${words}, absent in ${plural(missed(s), 'paper')}` : words
}
const print = () => window.print()
</script>

<template>
  <main class="desk">
    <div class="tools">
      <RouterLink :to="back" class="ui-back"><ArrowLeft :size="16" /> {{ ofFamily ? 'Results' : 'Back to the exam' }}</RouterLink>
      <div class="ui-head">
        <div>
          <h1>{{ title }}</h1>
          <p v-if="data">{{ data.exam.name }}, {{ data.exam.className }}. {{ plural(shown.length, 'card') }} to print.</p>
        </div>
        <button type="button" class="ui-btn" :disabled="!shown.length" @click="print"><Printer :size="17" /> Print or save as PDF</button>
      </div>
      <div v-if="data && !ofFamily && data.students.length" class="choose">
        <label v-if="sections.length > 1" class="ui-field">Section
          <select v-model="section" @change="student = ''">
            <option value="">All sections</option>
            <option v-for="s in sections" :key="s" :value="s">{{ data.exam.className }} {{ s }}</option>
          </select>
        </label>
        <label class="ui-field">Student
          <select v-model="student">
            <option value="">Everyone</option>
            <option v-for="s in inSection" :key="s.enrolmentId" :value="s.enrolmentId">{{ s.name }}</option>
          </select>
        </label>
        <label v-if="!admit" class="ui-check"><input v-model="showRank" type="checkbox" /> Show rank in class</label>
      </div>
      <p v-if="undated" class="ui-problem">{{ plural(undated, 'paper has', 'papers have') }} no date yet. Add it on the exam’s page before you print.</p>
      <LoadingPanel v-if="isPending" :rows="6" label="Getting the cards ready…" />
      <ErrorPanel v-else-if="isError" :error="error" context="Could not prepare the cards" @retry="refetch" />
      <p v-else-if="!shown.length" class="ui-card ui-note">Nobody to print a card for.</p>
    </div>

    <div v-if="data && shown.length" class="sheets" tabindex="0" role="region" :aria-label="title">
      <article v-for="s in shown" :key="s.enrolmentId" class="sheet" :class="{ half: admit }" :aria-label="s.name">
        <div class="school">
          <h2>{{ data.school.name }}</h2>
          <p v-if="data.school.address || data.school.phone">{{ [data.school.address, data.school.phone && `Phone ${data.school.phone}`].filter(Boolean).join('. ') }}</p>
          <p class="what">{{ admit ? 'Admit card' : 'Report card' }}: {{ data.exam.name }}, {{ data.sessionName }}</p>
        </div>

        <div class="who">
          <dl>
            <div><dt>Name</dt><dd>{{ s.name }}</dd></div>
            <div><dt>Class</dt><dd>{{ data.exam.className }} {{ s.sectionName }}</dd></div>
            <div><dt>Roll number</dt><dd>{{ s.rollNo ?? '—' }}</dd></div>
            <div><dt>Admission number</dt><dd>{{ s.admissionNo }}</dd></div>
            <div><dt>Parent or guardian</dt><dd>{{ s.guardianName ?? '—' }}</dd></div>
            <div><dt>Date of birth</dt><dd>{{ s.dateOfBirth ? fullDay(s.dateOfBirth) : '—' }}</dd></div>
          </dl>
          <div v-if="admit" class="photo">Photo</div>
        </div>

        <table v-if="admit">
          <thead><tr><th>Subject</th><th>Date</th><th>Time</th></tr></thead>
          <tbody>
            <tr v-for="p in data.papers" :key="p.id">
              <td>{{ p.name }}</td>
              <td>{{ p.date ? `${shortDay(p.date)} ${p.date.slice(0, 4)}` : 'To be announced' }}</td>
              <td>{{ p.startTime ? clock(p.startTime) + (p.durationMin ? ` to ${clock(endTime(p.startTime, p.durationMin))}` : '') : '' }}</td>
            </tr>
          </tbody>
        </table>

        <template v-else-if="s.result">
          <table>
            <thead>
              <tr>
                <th>Subject</th><th v-for="[k, label] in parts" :key="k" class="num">{{ label }}</th>
                <th class="num">Marks</th><th class="num">Out of</th><th class="num">To pass</th><th>Grade</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in data.papers" :key="p.id">
                <td>{{ p.name }}</td>
                <td v-for="[k] in parts" :key="k" class="num">{{ markOf(s, p.id)?.[k] ?? '—' }}</td>
                <td class="num"><strong>{{ !markOf(s, p.id) ? '—' : markOf(s, p.id)!.absent ? 'Absent' : markOf(s, p.id)!.total }}</strong></td>
                <td class="num">{{ p.totalMax }}</td><td class="num">{{ p.passMarks }}</td><td>{{ markOf(s, p.id)?.grade ?? '—' }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td :colspan="1 + parts.length">Total</td><td class="num">{{ s.result.obtained }}</td><td class="num">{{ s.result.maxMarks }}</td><td></td>
                <td>{{ s.result.grade ?? '—' }}</td>
              </tr>
            </tfoot>
          </table>

          <dl class="sums">
            <div><dt>Result</dt><dd>{{ outcome(s) }}</dd></div>
            <div><dt>Percentage</dt><dd>{{ s.result.percentage === null ? '—' : `${s.result.percentage}%` }}</dd></div>
            <div v-if="showRank && s.result.rank"><dt>Rank in class</dt><dd>{{ s.result.rank }}</dd></div>
            <div v-if="s.attendance"><dt>Attendance</dt><dd>{{ s.attendance.attended }} of {{ s.attendance.days }} days</dd></div>
          </dl>
          <div class="remarks"><span>Class teacher’s remarks</span><i></i><i></i></div>
          <p v-if="data.scale.length" class="scale">Grades, by percentage: {{ data.scale.map((g) => (g.from ? `${g.grade} from ${g.from}` : `${g.grade} below that`)).join(', ') }}.</p>
        </template>

        <div class="signs">
          <span>Class teacher<small v-if="s.classTeacher">{{ s.classTeacher }}</small></span>
          <span>Principal</span>
          <span v-if="!admit">Parent or guardian</span>
        </div>
        <p v-if="!admit && data.exam.publishedOn" class="given">Results published {{ fullDay(data.exam.publishedOn) }}</p>
      </article>
    </div>
  </main>
</template>

<style scoped>
.desk { min-height: 100vh; padding: 24px 18px 60px; background: #e9ecf3; }
.tools { max-width: 210mm; margin: 0 auto 20px; }
.choose { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 18px; }
.choose .ui-field { flex: 0 1 220px; }
.choose .ui-check { min-height: 42px; }
.sheets { overflow-x: auto; display: grid; gap: 18px; justify-content: safe center; }

.sheet { position: relative; display: flex; flex-direction: column; width: 210mm; min-height: 297mm; padding: 14mm; background: #fff; color: #171a2b; font: 400 11pt/1.45 var(--font-body); break-after: page; }
.sheet:last-child { break-after: auto; }
.sheet.half { min-height: 0; break-after: auto; break-inside: avoid; }
.school { padding-bottom: 5mm; border-bottom: 0.6mm solid var(--indigo); text-align: center; }
.school h2 { margin: 0; font: 700 21pt/1.15 var(--font-head); color: var(--indigo-dark); }
.school p { margin: 1mm 0 0; font-size: 10pt; }
.school .what { margin-top: 3mm; font: 600 13pt/1.3 var(--font-head); }

.who { display: flex; gap: 8mm; margin: 6mm 0; }
dl { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 2mm 8mm; margin: 0; align-content: start; }
dl > div { display: flex; gap: 3mm; }
dt { flex: none; color: #4b5166; }
dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.photo { flex: none; display: grid; place-items: center; width: 28mm; height: 34mm; border: 0.3mm dashed #6b7186; color: #4b5166; font-size: 9pt; }

table { width: 100%; min-width: 0; border-collapse: collapse; }
th, td { padding: 2mm 3mm; border: 0.25mm solid #a9afc4; text-align: left; font: 400 11pt/1.4 var(--font-body); color: inherit; text-transform: none; letter-spacing: 0; }
th, tfoot td { font-weight: 600; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
tr { break-inside: avoid; }
.sums { flex: none; margin-top: 6mm; }

.remarks { margin-top: 8mm; }
.remarks span { color: #4b5166; }
.remarks i { display: block; height: 9mm; border-bottom: 0.25mm solid #a9afc4; }
.scale { margin: 6mm 0 0; font-size: 9pt; color: #4b5166; }
.signs { display: flex; gap: 12mm; margin-top: auto; padding-top: 22mm; }
/* Two to a page, with up to eight papers on each. */
.half { font-size: 10pt; line-height: 1.35; }
.half .school { padding-bottom: 2.5mm; }
.half .school h2 { font-size: 17pt; }
.half .school .what { margin-top: 1.5mm; font-size: 12pt; }
.half .who { margin: 4mm 0; }
.half .photo { height: 27mm; width: 22mm; }
.half th, .half td { padding: 0.6mm 3mm; font-size: 10pt; line-height: 1.3; }
.half .signs { padding-top: 10mm; }
.signs span { flex: 1; padding-top: 1.5mm; border-top: 0.25mm solid #171a2b; text-align: center; font-size: 10pt; }
.signs small { display: block; font-size: 9pt; }
.given { margin: 4mm 0 0; text-align: center; font-size: 9pt; color: #4b5166; }

@page card { size: A4; margin: 10mm 12mm; }
@media print {
  .tools { display: none; }
  .desk { min-height: 0; padding: 0; background: none; }
  .sheets { display: block; overflow: visible; }
  .sheet { page: card; width: auto; min-height: 275mm; padding: 0 0.5mm; /* or the last border is cut off */ }
  .sheet.half { min-height: 0; }
  .sheet.half + .sheet.half { margin-top: 5mm; padding-top: 5mm; border-top: 0.3mm dashed #6b7186; }
}
</style>
