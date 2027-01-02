<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Download, FileSpreadsheet } from 'lucide-vue-next'
import { government, school } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { plural } from '../../lib/format'
import { listSheet, readStudentSheet, studentSheet } from '../../lib/government'
import { withProblems } from '../../lib/student-import'
import { readSheets, saveWorkbook, SheetError } from '../../lib/xlsx'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { GovernmentSaved } from '../../api/types'

const queryClient = useQueryClient()
const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ['government', 'classes'], queryFn: government.classes })
const total = computed(() => (data.value?.data ?? []).reduce((t, c) => ({ students: t.students + c.students, ready: t.ready + c.ready }), { students: 0, ready: 0 }))

const message = (e: unknown, otherwise: string) => (e instanceof ApiError || e instanceof SheetError ? e.message : otherwise)

// --------------------------------------------------------------- the sheet

const sheet = useMutation({
  mutationFn: () => government.students(undefined, true),
  onSuccess: (r) => saveWorkbook('Government records', studentSheet(r.fields, r.data)),
})

const fields = computed(() => data.value?.fields ?? [])
const fileName = ref('')
const read = ref<ReturnType<typeof readStudentSheet>>(null)
const problem = ref('')
const result = ref<GovernmentSaved | null>(null)

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // So that the same file, corrected, can be chosen again.
  input.value = ''
  if (!file) return
  problem.value = ''
  result.value = null
  read.value = null
  fileName.value = file.name
  try {
    const sheets = await readSheets(file)
    read.value = readStudentSheet(fields.value, sheets)
    if (!read.value) problem.value = 'There is no “Admission number” column in this file. Use the sheet from here.'
    else if (!read.value.rows.length) problem.value = 'There are no students below the column names.'
    else save.mutate(true)
  } catch (e) {
    problem.value = message(e, 'This file could not be read. Save it as an Excel workbook (.xlsx) and try again.')
  }
}

const save = useMutation({
  mutationFn: (dryRun: boolean) => government.save(read.value!.rows, { dryRun, blank: 'keep' }),
  onMutate: () => (problem.value = ''),
  onSuccess: async (r) => {
    result.value = r
    if (r.saved) await Promise.all([queryClient.invalidateQueries({ queryKey: ['government'] }), queryClient.invalidateQueries({ queryKey: ['students'] })])
  },
  onError: (e) => (problem.value = message(e, 'The answers could not be saved. Try again.')),
})
const label = (key: string) => fields.value.find((f) => f.key === key)?.label ?? key
const FIRST = 50
const marked = () =>
  saveWorkbook(`${fileName.value.replace(/\.\w+$/, '')} to fix`, { name: 'Students', ...withProblems(read.value!.lines, read.value!.header, result.value!.problems), widths: [60] })

// ------------------------------------------------------------- year's end

const sessions = useQuery({ queryKey: ['school', 'sessions'], queryFn: school.sessions })
const year = ref('')
watch(() => sessions.data.value, (s) => (year.value ||= s?.data.find((x) => x.isCurrent)?.id ?? ''), { immediate: true })
const yearEnd = useMutation({
  mutationFn: () => government.yearEnd(year.value),
  onSuccess: (r) => saveWorkbook(`Results and attendance ${r.session}`, listSheet('Year end', r.columns, r.rows)),
})
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Government records</h1>
      <p>What UDISE+, APAAR and CBSE ask about your students. Fill the gaps here, then copy the answers to their websites.</p>
    </div>
  </div>

  <LoadingPanel v-if="isPending" :rows="5" label="Loading classes…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not load government records" @retry="refetch" />
  <div v-else-if="data" class="ui-stack">
    <section class="ui-card" aria-labelledby="classes">
      <div class="ui-card-head">
        <h2 id="classes">Classes</h2>
        <span v-if="total.students" :class="['ui-chip', total.ready === total.students ? 'ui-chip--good' : 'ui-chip--warn']">{{ total.ready }} of {{ total.students }} ready</span>
      </div>
      <p class="ui-note">A student is ready when every question on the {{ data.form }} form that needs an answer has one. Compare it with this year’s form when it comes out.</p>
      <p v-if="!data.school.udiseCode" class="ui-note">Your school’s UDISE code is not saved yet. <RouterLink to="/app/setup">Add it in School setup</RouterLink>.</p>
      <p v-if="!data.data.length" class="ui-note">No students have a class this year.</p>
      <ul v-else class="ui-rows">
        <li v-for="c in data.data" :key="c.sectionId">
          <div>
            <strong>{{ c.className }} {{ c.sectionName }}</strong>
            <small>{{ plural(c.students, 'student') }}<template v-if="c.withoutPen">, {{ c.withoutPen }} without a PEN</template></small>
          </div>
          <span :class="['ui-chip', c.ready === c.students ? 'ui-chip--good' : 'ui-chip--warn']">{{ c.ready === c.students ? 'All ready' : `${c.students - c.ready} with gaps` }}</span>
          <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/government/${c.sectionId}`" :aria-label="`Open ${c.className} ${c.sectionName}`">Open</RouterLink>
        </li>
      </ul>
    </section>

    <section v-if="data.data.length" class="ui-card" aria-labelledby="excel">
      <div class="ui-card-head">
        <h2 id="excel">Fill the gaps in Excel</h2>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="sheet.isPending.value" @click="sheet.mutate()"><Download :size="16" /> {{ sheet.isPending.value ? 'Making it…' : 'Get the sheet' }}</button>
      </div>
      <p class="ui-note">The sheet has every student and what you already know. Pick answers from the lists in the cells, then choose the file here. Empty cells change nothing.</p>
      <p v-if="sheet.isError.value" class="ui-problem" role="alert">{{ message(sheet.error.value, 'The sheet could not be made. Try again.') }}</p>
      <label class="drop">
        <FileSpreadsheet :size="26" aria-hidden="true" />
        <span v-if="fileName"><strong>{{ fileName }}</strong><br />Choose a different file</span>
        <span v-else><strong>Choose the filled-in sheet</strong><br />It is checked first. Nothing is saved until you say so.</span>
        <input type="file" class="ui-sr" aria-label="Filled-in sheet" accept=".xlsx,.xlsm,.csv" @change="onFile" />
      </label>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <p v-else-if="save.isPending.value" class="ui-note" role="status">{{ result ? 'Saving…' : 'Checking…' }}</p>

      <div v-if="result" role="status" class="answer">
        <template v-if="result.problems.length">
          <div class="ui-card-head">
            <h3>{{ plural(result.problemRows, 'row') }} to put right</h3>
            <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="marked"><Download :size="16" /> Get my file with the problems marked</button>
          </div>
          <p class="ui-note">Nothing has been saved. Correct these in Excel, then choose the file again.</p>
          <div class="ui-scroll" tabindex="0" role="region" aria-label="Problems">
            <table class="ui-table">
              <thead><tr><th class="num">Row</th><th>Column</th><th>Problem</th></tr></thead>
              <tbody><tr v-for="(p, i) in result.problems.slice(0, FIRST)" :key="i"><td class="num">{{ p.row }}</td><td>{{ label(p.field) }}</td><td>{{ p.message }}</td></tr></tbody>
            </table>
          </div>
          <p v-if="result.problems.length + result.truncatedProblems > FIRST" class="ui-note">And {{ result.problems.length + result.truncatedProblems - FIRST }} more, marked in the file.</p>
        </template>
        <p v-else-if="result.saved" class="ui-done">{{ plural(result.answers, 'answer') }} saved for {{ plural(result.saved, 'student') }}.</p>
        <p v-else-if="!result.students" class="ui-note">This file has nothing new. Everything in it is already saved.</p>
        <template v-else>
          <h3>{{ plural(result.answers, 'new answer') }} for {{ plural(result.students, 'student') }}</h3>
          <p class="ui-note">No mistakes found. Nothing has been saved yet.</p>
        </template>
        <ul v-if="result.warnings.length && !result.saved" class="ui-rows warnings"><li v-for="(w, i) in result.warnings.slice(0, FIRST)" :key="i"><div>Row {{ w.row }}: {{ w.message }}</div></li></ul>
        <div v-if="!result.problems.length && !result.saved && result.students" class="ui-actions">
          <button type="button" class="ui-btn" :disabled="save.isPending.value" @click="save.mutate(false)">{{ save.isPending.value ? 'Saving…' : `Save ${plural(result.answers, 'answer')}` }}</button>
        </div>
      </div>
    </section>

    <section class="ui-card" aria-labelledby="year-end">
      <h2 id="year-end">End of the school year</h2>
      <p class="ui-note">Each student’s result, marks and days attended, for the “Progression” page of UDISE+. Results come from moving students to the next year, and marks from the last exam you published.</p>
      <div class="row">
        <label class="ui-field">School year
          <select v-model="year"><option v-for="s in sessions.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.name }}</option></select>
        </label>
        <button type="button" class="ui-btn ui-btn--quiet" :disabled="!year || yearEnd.isPending.value" @click="yearEnd.mutate()"><Download :size="17" /> {{ yearEnd.isPending.value ? 'Making it…' : 'Get the list' }}</button>
      </div>
      <p v-if="yearEnd.isError.value" class="ui-problem" role="alert">{{ message(yearEnd.error.value, 'The list could not be made. Try again.') }}</p>
      <p v-else-if="yearEnd.data.value?.waiting" class="ui-note" role="status">{{ plural(yearEnd.data.value.waiting, 'student') }} not moved to the next year yet, so their result is empty.</p>
    </section>

    <section class="ui-card" aria-labelledby="where">
      <h2 id="where">Where the answers go</h2>
      <dl class="where">
        <dt>UDISE+</dt><dd>Typed on its website. The sheet shows each question’s number and the code to choose.</dd>
        <dt>APAAR ID</dt><dd>Made inside UDISE+, only after the parents sign the form. It also needs the Aadhaar number, which EduNova does not keep. Save the finished ID here.</dd>
        <dt>CBSE Classes 9 and 11</dt><dd>Download CBSE’s own Excel file after signing in, and fill it from the CBSE list on the class’s page. CBSE takes that file once only.</dd>
        <dt>CBSE Classes 10 and 12</dt><dd>Typed on its website from the same list.</dd>
      </dl>
    </section>
  </div>
</template>

<style scoped>
.drop { display: flex; align-items: center; gap: 16px; margin-top: 14px; padding: 20px; border: 2px dashed #c9cfee; border-radius: 16px; color: var(--slate); font-size: 0.95rem; line-height: 1.5; cursor: pointer; }
.drop strong { color: var(--ink); overflow-wrap: anywhere; }
.drop svg { flex: none; color: var(--indigo); }
.drop:hover { background: var(--indigo-50); }
.drop:focus-within { outline: 3px solid var(--saffron); outline-offset: 2px; }
.ui-note a { color: var(--indigo); }
.answer { margin-top: 18px; }
h3 { margin: 0 0 4px; font: 700 1rem/1.3 var(--font-head); color: var(--ink); }
.warnings { max-height: 260px; overflow-y: auto; font-size: 0.95rem; line-height: 1.5; }
.row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin-top: 12px; }
.row .ui-field { flex: 0 1 240px; }
.where { display: grid; grid-template-columns: 200px 1fr; gap: 12px 20px; margin: 14px 0 0; font-size: 0.95rem; line-height: 1.5; }
.where dt { font-weight: 600; color: var(--ink); }
.where dd { margin: 0; color: var(--slate); max-width: 65ch; }
@media (max-width: 620px) { .where { grid-template-columns: 1fr; gap: 2px; } .where dd { margin-bottom: 12px; } }
</style>
