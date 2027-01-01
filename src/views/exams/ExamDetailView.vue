<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Plus, Printer, Save } from 'lucide-vue-next'
import { exams, school } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { can } from '../../session'
import { OUTCOME } from '../../lib/exams'
import { clock, shortDay } from '../../lib/format'
import LoadingPanel from '../../components/LoadingPanel.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import ExamActions from './ExamActions.vue'
import MarksFromExcel from './MarksFromExcel.vue'
import { sheetTitle, type MarkDraft, type Paper } from '../../lib/marks-sheet'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const examId = computed(() => String(route.params.id))

const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['exams', examId.value]),
  queryFn: () => exams.get(examId.value),
})

type Exam = {
  id: string
  name: string
  status: string
  className: string
  classLevelId: string
  publishedAt: string | null
  marksMissing?: number
  subjects: Record<string, string | number | null>[]
}
const exam = computed(() => data.value as unknown as Exam | undefined)
const actions = computed(() => exam.value && {
  ...exam.value,
  // Unknown, not zero, until the server says what is missing.
  marksEntered: exam.value.marksMissing === undefined
    ? undefined
    : exam.value.subjects.reduce((n, p) => n + Number(p.marksEntered), 0),
})
const problem = ref('')

// The same rules the server applies.
const canAddPaper = computed(() => can('exam.configure') && ['draft', 'scheduled', 'mark_entry'].includes(exam.value?.status ?? ''))
/** Nothing to open before mark entry; only looking once it has closed. */
const marksLabel = computed(() => {
  const status = exam.value?.status ?? ''
  if (status === 'mark_entry') return 'Enter marks'
  return ['moderation', 'published', 'locked'].includes(status) ? 'See marks' : ''
})

const sections = useQuery({
  queryKey: ['school', 'sections'],
  queryFn: () => school.sections(),
  staleTime: 300_000,
})
const subjects = useQuery({
  queryKey: ['school', 'subjects'],
  queryFn: school.subjects,
  enabled: computed(() => can('exam.configure')),
  staleTime: 300_000,
})

// -------------------------------------------------------------- add paper

const blank = () => ({ subjectId: '', examDate: '', startTime: '', durationMin: '' as number | string, theoryMax: 80, practicalMax: 20, objectiveMax: 0, passMarks: 33 })
const paper = ref(blank())
/** The paper being changed, or none while adding one. */
const editing = ref('')
function edit(p: Record<string, string | number | null>) {
  editing.value = String(p.id)
  paperError.value = ''
  paper.value = {
    subjectId: String(p.subjectId),
    examDate: String(p.examDate ?? '').slice(0, 10), startTime: String(p.startTime ?? ''), durationMin: p.durationMin ?? '',
    theoryMax: Number(p.theoryMax), practicalMax: Number(p.practicalMax), objectiveMax: Number(p.objectiveMax), passMarks: Number(p.passMarks),
  }
}
function stopEditing() {
  editing.value = ''
  paperError.value = ''
  paper.value = blank()
}
const paperError = ref('')

const addPaper = useMutation({
  mutationFn: () =>
    exams.addPaper(examId.value, {
      subjectId: paper.value.subjectId,
      examDate: paper.value.examDate || null,
      startTime: paper.value.startTime || null,
      durationMin: Number(paper.value.durationMin) || null,
      objectiveMax: paper.value.objectiveMax,
      theoryMax: Number(paper.value.theoryMax),
      practicalMax: Number(paper.value.practicalMax),
      passMarks: Number(paper.value.passMarks),
    }),
  onSuccess: async () => {
    // The next paper is usually at the same time of day.
    const { startTime, durationMin } = paper.value
    stopEditing()
    paper.value = { ...blank(), startTime, durationMin }
    await queryClient.invalidateQueries({ queryKey: ['exams'] })
  },
  onError: (caught) => {
    paperError.value = caught instanceof ApiError ? caught.message : 'Could not save the paper.'
  },
})

// Cards need the server that came with them: an older one sends no start times.
const canPrint = computed(() => exam.value?.subjects.some((p) => 'startTime' in p) ?? false)
const admitCards = computed(() => canPrint.value && ['scheduled', 'mark_entry'].includes(exam.value?.status ?? ''))
const reportCards = computed(() => canPrint.value && ['published', 'locked'].includes(exam.value?.status ?? ''))

// ------------------------------------------------------------ mark sheet

const activePaper = ref('')
const activeSection = ref('')

/** Only the sections of the class sitting this exam. */
const classSections = computed(() => (sections.data.value?.data ?? []).filter((s) => s.classId === exam.value?.classLevelId))
watch(classSections, (list) => {
  if (!activeSection.value && list.length) activeSection.value = list[0]!.id
}, { immediate: true })

const sheet = useQuery({
  queryKey: computed(() => ['exams', 'marks', activePaper.value, activeSection.value]),
  queryFn: () => exams.marks(activePaper.value, activeSection.value),
  enabled: computed(() => Boolean(activePaper.value && activeSection.value)),
  retry: false,
})

type Sheet = {
  subjectName: string
  examStatus: string
  canEnter: boolean
  maxima: { theory: number; practical: number; objective: number; total: number; pass: number }
  students: Record<string, string | number | boolean | null>[]
}
const sheetData = computed(() => sheet.data.value as unknown as Sheet | undefined)

const draft = ref<Record<string, MarkDraft>>({})
const saveError = ref('')
const marksSaved = ref(false)
watch([activePaper, activeSection], () => (marksSaved.value = false))

watch(sheetData, (s) => {
  if (!s) return
  draft.value = Object.fromEntries(
    s.students.map((st) => [
      String(st.enrolmentId),
      {
        theory: st.theoryMarks === null || st.theoryMarks === undefined ? '' : String(st.theoryMarks),
        practical: st.practicalMarks === null || st.practicalMarks === undefined ? '' : String(st.practicalMarks),
        absent: Boolean(st.isAbsent),
      },
    ]),
  )
  saveError.value = ''
})

/** What a sheet from Excel is matched against. */
const forExcel = computed<Paper | undefined>(() => {
  const s = sheetData.value
  const section = classSections.value.find((c) => c.id === activeSection.value)
  return s && section && exam.value && {
    title: sheetTitle(exam.value.name, s.subjectName, `${section.className} ${section.name}`),
    maxima: s.maxima,
    students: s.students.map((st) => ({
      enrolmentId: String(st.enrolmentId),
      rollNo: st.rollNo as string | null,
      name: String(st.name),
      admissionNo: st.admissionNo as string | undefined,
    })),
  }
})
function fill(marks: Record<string, MarkDraft>) {
  marksSaved.value = false
  Object.assign(draft.value, marks)
}

const saveMarks = useMutation({
  mutationFn: () =>
    exams.saveMarks(activePaper.value, {
      sectionId: activeSection.value,
      entries: Object.entries(draft.value)
        .filter(([, v]) => v.absent || v.theory !== '' || v.practical !== '')
        .map(([enrolmentId, v]) => ({
          enrolmentId,
          isAbsent: v.absent,
          ...(v.absent
            ? {}
            : {
                theoryMarks: v.theory === '' ? null : Number(v.theory),
                practicalMarks: v.practical === '' ? null : Number(v.practical),
              }),
        })),
    }),
  onMutate: () => (marksSaved.value = false),
  onSuccess: async () => {
    saveError.value = ''
    marksSaved.value = true
    await queryClient.invalidateQueries({ queryKey: ['exams'] })
  },
  onError: (caught) => {
    saveError.value = caught instanceof ApiError ? caught.message : 'Could not save the marks.'
  },
})

function totalFor(enrolmentId: string) {
  const row = draft.value[enrolmentId]
  if (!row || row.absent) return '—'
  const sum = (Number(row.theory) || 0) + (Number(row.practical) || 0)
  return sum === 0 && row.theory === '' && row.practical === '' ? '—' : String(sum)
}

function overMax(enrolmentId: string, field: 'theory' | 'practical') {
  const row = draft.value[enrolmentId]
  const max = field === 'theory' ? sheetData.value?.maxima.theory : sheetData.value?.maxima.practical
  return row && row[field] !== '' && max !== undefined && Number(row[field]) > max
}

const anyOverMax = computed(() =>
  Object.keys(draft.value).some((id) => overMax(id, 'theory') || overMax(id, 'practical')),
)

const results = useQuery({
  queryKey: computed(() => ['exams', examId.value, 'results']),
  queryFn: () => exams.results(examId.value),
  enabled: computed(() => ['published', 'locked'].includes(exam.value?.status ?? '')),
})
</script>

<template>
  <RouterLink to="/app/exams" class="back-link"><ArrowLeft :size="16" /> All exams</RouterLink>

  <LoadingPanel v-if="isPending" :rows="4" label="Loading exam…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not load this exam" @retry="refetch" />

  <template v-else-if="exam">
    <div class="page-head">
      <div>
        <p class="eyebrow">{{ exam.className }}</p>
        <h1>{{ exam.name }}</h1>
        <p><span :class="['status-pill', exam.status]">{{ exam.status.replace('_', ' ') }}</span></p>
      </div>
      <ExamActions v-if="actions" :exam="actions" @problem="problem = $event" @deleted="router.push('/app/exams')" />
    </div>
    <p v-if="problem" class="login-error" role="alert">{{ problem }}</p>

    <article class="panel">
      <div class="panel-head">
        <div><h3>Papers</h3><p>Nobody can be given more than a paper’s total.</p></div>
        <RouterLink v-if="admitCards" class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/exams/${examId}/print/admit`"><Printer :size="15" /> Admit cards</RouterLink>
      </div>

      <div v-if="exam.subjects.length" class="ui-scroll" tabindex="0" role="region" aria-label="Papers">
      <table class="data-table">
        <thead>
          <tr><th>Subject</th><th>When</th><th class="num">Theory</th><th class="num">Practical</th><th class="num">Total</th><th class="num">Pass</th><th class="num">Marked</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="p in exam.subjects" :key="String(p.id)">
            <td><strong>{{ p.subjectName }}</strong></td>
            <td>{{ p.examDate ? shortDay(String(p.examDate)) : 'No date' }}<template v-if="p.startTime">, {{ clock(String(p.startTime)) }}</template></td>
            <td class="num">{{ Number(p.theoryMax) }}</td>
            <td class="num">{{ Number(p.practicalMax) }}</td>
            <td class="num">{{ Number(p.totalMax) }}</td>
            <td class="num">{{ Number(p.passMarks) }}</td>
            <td class="num">{{ p.marksEntered }}</td>
            <td class="row-buttons">
              <button v-if="canAddPaper" class="mini" :aria-label="`Edit ${p.subjectName}`" @click="edit(p)">Edit</button>
              <button v-if="marksLabel" class="mini" @click="activePaper = String(p.id)">
                {{ activePaper === String(p.id) ? 'Open' : marksLabel }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      </div>
      <p v-else class="muted">No papers yet.</p>

      <form v-if="canAddPaper" class="add-paper" @submit.prevent="addPaper.mutate()">
        <select v-model="paper.subjectId" required aria-label="Subject" :disabled="Boolean(editing)">
          <option value="" disabled>Subject…</option>
          <option v-for="s in subjects.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
        <label>Date<input v-model="paper.examDate" type="date" class="wide" /></label>
        <label>Starts<input v-model="paper.startTime" type="time" class="wide" /></label>
        <label>Minutes<input v-model="paper.durationMin" type="number" min="1" max="600" /></label>
        <label>Theory<input v-model="paper.theoryMax" type="number" min="0" max="1000" /></label>
        <label>Practical<input v-model="paper.practicalMax" type="number" min="0" max="1000" /></label>
        <label>Pass<input v-model="paper.passMarks" type="number" min="0" max="1000" /></label>
        <button class="primary" :disabled="!paper.subjectId || addPaper.isPending.value"><template v-if="editing">Save paper</template><template v-else><Plus :size="15" /> Add</template></button>
        <button v-if="editing" type="button" class="mini" @click="stopEditing">Cancel</button>
      </form>
      <p v-if="paperError" class="login-error">{{ paperError }}</p>
    </article>

    <!-- Mark sheet -->
    <article v-if="activePaper" class="panel" @input="marksSaved = false">
      <div class="panel-head">
        <div>
          <h3>Mark entry<template v-if="sheetData"> — {{ sheetData.subjectName }}</template></h3>
          <p v-if="sheetData">Theory out of {{ sheetData.maxima.theory }}, practical out of {{ sheetData.maxima.practical }}.</p>
        </div>
        <select v-model="activeSection" aria-label="Section">
          <option v-for="s in classSections" :key="s.id" :value="s.id">
            {{ s.className }} · {{ s.name }}
          </option>
        </select>
      </div>

      <LoadingPanel v-if="sheet.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="sheet.isError.value" :error="sheet.error.value" @retry="sheet.refetch" />

      <template v-else-if="sheetData">
        <p v-if="!sheetData.canEnter" class="notice-inline">
          <template v-if="sheetData.examStatus === 'mark_entry'">You can view these marks. Only the {{ sheetData.subjectName }} teacher of this class can change them.</template>
          <template v-else>Marks can only be entered while the exam is open for mark entry (it is “{{ sheetData.examStatus.replace('_', ' ') }}”).</template>
        </p>
        <MarksFromExcel v-else-if="forExcel && sheetData.students.length" :paper="forExcel" :draft="draft" @fill="fill" />

        <table class="data-table">
          <thead>
            <tr><th>Roll</th><th>Student</th><th class="num">Theory</th><th class="num">Practical</th><th class="num">Total</th><th>Absent</th></tr>
          </thead>
          <tbody>
            <tr v-for="st in sheetData.students" :key="String(st.enrolmentId)">
              <td class="mono">{{ st.rollNo ?? '—' }}</td>
              <td><strong>{{ st.name }}</strong></td>
              <td class="num">
                <input
                  v-model="draft[String(st.enrolmentId)]!.theory"
                  :aria-label="`Theory marks for ${st.name}`"
                  type="number" min="0" step="any" :max="sheetData.maxima.theory"
                  :disabled="!sheetData.canEnter || draft[String(st.enrolmentId)]!.absent"
                  :class="{ invalid: overMax(String(st.enrolmentId), 'theory') }"
                />
              </td>
              <td class="num">
                <input
                  v-model="draft[String(st.enrolmentId)]!.practical"
                  :aria-label="`Practical marks for ${st.name}`"
                  type="number" min="0" step="any" :max="sheetData.maxima.practical"
                  :disabled="!sheetData.canEnter || draft[String(st.enrolmentId)]!.absent"
                  :class="{ invalid: overMax(String(st.enrolmentId), 'practical') }"
                />
              </td>
              <td class="num total">{{ totalFor(String(st.enrolmentId)) }}</td>
              <td>
                <input
                  v-model="draft[String(st.enrolmentId)]!.absent"
                  type="checkbox" :aria-label="`${st.name} was absent`"
                  :disabled="!sheetData.canEnter"
                />
              </td>
            </tr>
          </tbody>
        </table>

        <p v-if="anyOverMax" class="hint-error">Some marks are above the paper maximum.</p>
        <p v-if="saveError" class="login-error">{{ saveError }}</p>
        <p v-if="marksSaved" class="ui-done" role="status">Marks saved.</p>

        <div v-if="sheetData.canEnter" class="save-bar">
          <button class="primary" :disabled="anyOverMax || saveMarks.isPending.value" @click="saveMarks.mutate()">
            <Save :size="16" /> {{ saveMarks.isPending.value ? 'Saving…' : 'Save marks' }}
          </button>
        </div>
      </template>
    </article>

    <!-- Results -->
    <article v-if="results.data.value?.data.length" class="panel">
      <div class="panel-head">
        <div>
          <h3>Results</h3>
          <p>
            Published{{ exam.publishedAt ? ` on ${new Date(String(exam.publishedAt)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : '' }}<template v-if="exam.status === 'locked'"> and locked</template>.
          </p>
        </div>
        <RouterLink v-if="reportCards" class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/exams/${examId}/print/report`"><Printer :size="15" /> Report cards</RouterLink>
      </div>
      <table class="data-table">
        <thead>
          <tr><th class="num">Rank</th><th>Student</th><th class="num">Obtained</th><th class="num">Percentage</th><th>Grade</th><th>Outcome</th><th v-if="reportCards"><span class="ui-sr">Report card</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in results.data.value.data" :key="String(r.enrolmentId)">
            <td class="num">{{ r.outcome === 'absent' ? '—' : r.rank }}</td>
            <td><strong>{{ r.name }}</strong></td>
            <td class="num">{{ Number(r.obtained) }} / {{ Number(r.maxMarks) }}</td>
            <td class="num">{{ r.outcome === 'absent' ? '—' : `${Number(r.percentage)}%` }}</td>
            <td>{{ r.outcome === 'absent' ? '—' : r.grade ?? '—' }}</td>
            <td><span :class="['badge', String(r.outcome)]">{{ OUTCOME[String(r.outcome)] ?? r.outcome }}</span></td>
            <td v-if="reportCards"><RouterLink :to="`/app/exams/${examId}/print/report?student=${r.enrolmentId}`" :aria-label="`Report card for ${r.name}`">Report card</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </article>
  </template>
</template>

<style scoped>
.back-link { display: inline-flex; align-items: center; gap: 6px; margin-bottom: 16px; font-size: 0.86rem; text-decoration: none; color: inherit; opacity: 0.8; }
.status-pill { display: inline-block; padding: 3px 11px; border-radius: 999px; font-size: 0.82rem; font-weight: 700; text-transform: capitalize; background: rgba(148,163,184,0.16); }
.status-pill.mark_entry { background: rgba(59,130,246,0.13); color: #1d4ed8; }
.status-pill.published { background: rgba(22,163,74,0.13); color: #15803d; }
.status-pill.locked { background: rgba(71,85,105,0.16); color: #334155; }

.panel-head select { padding: 8px 11px; border-radius: 9px; border: 1px solid rgba(148,163,184,0.3); background: var(--surface,#fff); font: inherit; font-size: 0.85rem; }

.data-table { width: 100%; border-collapse: collapse; font-size: 0.95rem; }
.data-table th { padding: 9px 12px; text-align: left; font-size: 0.82rem; border-bottom: 1px solid rgba(148,163,184,0.22); }
.data-table td { padding: 8px 12px; border-bottom: 1px solid rgba(148,163,184,0.12); }
.data-table tbody tr:last-child td { border-bottom: none; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
th.num { text-align: right; }
.mono { font-variant-numeric: tabular-nums; }
.total { font-weight: 700; }
.muted { }

.data-table input[type='number'] {
  width: 72px; padding: 6px 8px; text-align: right;
  border-radius: 8px; border: 1px solid rgba(148,163,184,0.34);
  font: inherit; font-variant-numeric: tabular-nums;
}
.data-table input.invalid { border-color: #dc2626; background: rgba(220,38,38,0.05); }
.data-table input:disabled { opacity: 0.45; }

.add-paper { display: flex; gap: 10px; align-items: flex-end; flex-wrap: wrap; padding-top: 14px; margin-top: 14px; border-top: 1px solid rgba(148,163,184,0.18); }
.add-paper select { padding: 9px 11px; border-radius: 9px; border: 1px solid rgba(148,163,184,0.34); background: var(--surface,#fff); font: inherit; }
.add-paper label { display: grid; gap: 5px; font-size: 0.82rem; font-weight: 600; }
.add-paper label input { width: 84px; padding: 9px 10px; border-radius: 9px; border: 1px solid rgba(148,163,184,0.34); font: inherit; font-weight: 400; }
.add-paper label input.wide { width: 148px; }
.row-buttons { text-align: right; white-space: nowrap; }
.row-buttons .mini + .mini { margin-left: 6px; }
.add-paper .primary, .save-bar .primary {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 10px 16px; border: none; border-radius: 9px;
  background: var(--brand,#5b4df7); color: #fff; font: inherit; font-weight: 600; cursor: pointer;
}
.add-paper .primary:disabled, .save-bar .primary:disabled { opacity: 0.5; cursor: default; }

.mini { padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(148,163,184,0.32); background: none; font: inherit; font-size: 0.8rem; cursor: pointer; }
.save-bar { display: flex; justify-content: flex-end; margin-top: 16px; }
.notice-inline { margin: 0 0 14px; padding: 11px 14px; border-radius: 10px; font-size: 0.86rem; background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.24); color: #1e40af; }
.hint-error { margin: 12px 0 0; font-size: 0.83rem; color: #b91c1c; }

.badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 0.82rem; font-weight: 600; background: rgba(148,163,184,0.16); }
.badge.pass { background: rgba(22,163,74,0.13); color: #15803d; }
.badge.fail { background: rgba(220,38,38,0.11); color: #b91c1c; }
</style>
