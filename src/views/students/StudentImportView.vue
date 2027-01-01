<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Download, FileSpreadsheet, Upload } from 'lucide-vue-next'
import { onboarding } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { plural } from '../../lib/format'
import { parseCsv } from '../../lib/csv'
import { FIELDS, findHeader, guessColumns, toStudents, withProblems, type Columns } from '../../lib/student-import'
import { readSheets, saveWorkbook, SheetError, type Sheet } from '../../lib/xlsx'

const queryClient = useQueryClient()

// ------------------------------------------------------------- the file

const sheets = ref<Sheet[]>([])
const picked = ref(0)
const fileName = ref('')
const pasted = ref('')
const problem = ref('')

const lines = computed(() => sheets.value[picked.value]?.lines ?? [])
const headerAt = computed(() => (lines.value.length ? findHeader(lines.value) : 0))
const header = computed(() => lines.value[headerAt.value]?.cells ?? [])

const columns = ref<Columns>({})
watch([lines], () => (columns.value = guessColumns(header.value)))

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // So that the same file, corrected, can be chosen again.
  input.value = ''
  if (!file) return
  clear()
  try {
    sheets.value = await readSheets(file)
    fileName.value = file.name
  } catch (e) {
    problem.value = e instanceof SheetError ? e.message : 'This file could not be read. Save it as an Excel workbook (.xlsx) and try again.'
  }
}

function onPaste() {
  const text = pasted.value
  clear()
  pasted.value = text
  const rows = parseCsv(text).map((cells, i) => ({ line: i + 1, cells: cells.map((c) => c.trim()) })).filter((l) => l.cells.some(Boolean))
  if (rows.length) sheets.value = [{ name: 'Pasted rows', lines: rows }]
}

function clear() {
  sheets.value = []
  picked.value = 0
  fileName.value = ''
  pasted.value = ''
  problem.value = ''
}

const students = computed(() => toStudents(lines.value, headerAt.value, columns.value))
const missing = computed(() => FIELDS.filter((f) => f.required && columns.value[f.key] === undefined))
const shown = computed(() => FIELDS.filter((f) => columns.value[f.key] !== undefined))

const template = () =>
  saveWorkbook('Students to import', { name: 'Students', header: 1, rows: [FIELDS.map((f) => f.label)], widths: FIELDS.map((f) => Math.max(14, f.label.length + 3)) })

// ------------------------------------------------- check, then import

type Result = Awaited<ReturnType<typeof onboarding.importStudents>>
const result = ref<Result | null>(null)
const serverError = ref('')
const answer = ref<HTMLElement | null>(null)

const run = useMutation({
  mutationFn: (how: 'check' | 'import') => onboarding.importStudents(students.value, how === 'check'),
  onMutate: () => (serverError.value = ''),
  onSuccess: async (res) => {
    result.value = res
    // On a phone the answer would be below the screen.
    void nextTick(() => answer.value?.scrollIntoView({ block: 'nearest' }))
    if (res.imported > 0) {
      await queryClient.invalidateQueries({ queryKey: ['students'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    }
  },
  onError: (caught) => (serverError.value = caught instanceof ApiError ? caught.message : 'The students could not be imported.'),
})
// An answer about one file says nothing about the next.
watch([students], () => { result.value = null; serverError.value = '' })

const passed = computed(() => result.value?.dryRun === true && !result.value.problems.length)
const done = computed(() => (result.value?.imported ?? 0) > 0)
const warnings = computed(() => result.value?.warnings ?? [])
const label = (field: string) => FIELDS.find((f) => f.key === field)?.label ?? field
const FIRST = 50

const marked = () =>
  saveWorkbook(`${(fileName.value || 'Students').replace(/\.\w+$/, '')} to fix`, { name: 'Students', ...withProblems(lines.value, headerAt.value, result.value!.problems), widths: [60] })
</script>

<template>
  <RouterLink to="/app/students" class="ui-back"><ArrowLeft :size="16" /> All students</RouterLink>

  <div class="ui-head">
    <div>
      <h1>Import students</h1>
      <p>Bring in your list from Excel. Nothing is saved until the whole file has been checked.</p>
    </div>
  </div>

  <section v-if="done" class="ui-card" aria-labelledby="done">
    <h2 id="done">{{ plural(result!.imported, 'student') }} imported</h2>
    <p class="ui-note">They are on the student list now, with their class and parent.</p>
    <div class="ui-actions">
      <button type="button" class="ui-btn ui-btn--quiet" @click="clear">Import another file</button>
      <RouterLink class="ui-btn" to="/app/students">See the students</RouterLink>
    </div>
  </section>

  <div v-else class="ui-stack">
    <section class="ui-card" aria-labelledby="file">
      <div class="ui-card-head">
        <h2 id="file">Choose your file</h2>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="template"><Download :size="16" /> Get an empty sheet</button>
      </div>
      <label class="drop">
        <FileSpreadsheet :size="26" aria-hidden="true" />
        <span v-if="fileName"><strong>{{ fileName }}</strong><br />Choose a different file</span>
        <span v-else><strong>Choose an Excel or CSV file</strong><br />Your own list is fine. Extra columns are left out.</span>
        <input type="file" class="ui-sr" aria-label="Excel or CSV file" accept=".xlsx,.xlsm,.xls,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" @change="onFile" />
      </label>
      <details class="paste">
        <summary>Or copy the rows in Excel and paste them here</summary>
        <label class="ui-field"><span class="ui-sr">Pasted rows</span><textarea v-model="pasted" rows="5" placeholder="Include the row with the column names" @input="onPaste"></textarea></label>
      </details>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
    </section>

    <section v-if="lines.length" class="ui-card" aria-labelledby="columns">
      <div class="ui-card-head">
        <h2 id="columns">Match the columns</h2>
        <label v-if="sheets.length > 1" class="pick">Sheet
          <select v-model="picked" class="ui-select"><option v-for="(s, i) in sheets" :key="i" :value="i">{{ s.name }}</option></select>
        </label>
      </div>
      <p class="ui-note">Check that each one points to the right column of your file. Column names were found on row {{ lines[headerAt]!.line }}.</p>
      <div class="ui-form">
        <label v-for="f in FIELDS" :key="f.key" class="ui-field">
          <span>{{ f.label }}<small v-if="f.required"> (needed)</small></span>
          <select v-model="columns[f.key]">
            <option :value="undefined">Not in my file</option>
            <template v-for="(h, i) in header" :key="i"><option v-if="h" :value="i">{{ h }}</option></template>
          </select>
        </label>
      </div>

      <p v-if="missing.length" class="ui-problem" role="alert">Choose the column for: {{ missing.map((f) => f.label.toLowerCase()).join(', ') }}.</p>
      <p v-else-if="!students.length" class="ui-problem" role="alert">There are no students below the column names.</p>
      <template v-else>
        <h3>How the first rows will look</h3>
        <div class="ui-scroll" tabindex="0" role="region" aria-label="First rows">
          <table class="ui-table">
            <thead><tr><th v-for="f in shown" :key="f.key">{{ f.label }}</th></tr></thead>
            <tbody><tr v-for="(r, i) in students.slice(0, 5)" :key="i"><td v-for="f in shown" :key="f.key">{{ r[f.key] ?? '' }}</td></tr></tbody>
          </table>
        </div>
        <p v-if="students.length > 5" class="ui-note more">And {{ students.length - 5 }} more.</p>

        <p v-if="serverError" class="ui-problem" role="alert">{{ serverError }}</p>
        <div class="ui-actions">
          <button v-if="!passed" type="button" class="ui-btn" :disabled="run.isPending.value" @click="run.mutate('check')">{{ run.isPending.value ? 'Checking…' : `Check ${plural(students.length, 'student')}` }}</button>
        </div>
      </template>
    </section>

    <section v-if="result?.problems.length" ref="answer" class="ui-card" aria-labelledby="wrong" role="status">
      <div class="ui-card-head">
        <h2 id="wrong">{{ plural(result.summary.problemRows, 'row') }} to put right</h2>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="marked"><Download :size="16" /> Get my file with the problems marked</button>
      </div>
      <p class="ui-note">Nothing has been saved. Correct these in Excel, then choose the file again. The row numbers are the ones Excel shows.</p>
      <div class="ui-scroll" tabindex="0" role="region" aria-label="Problems">
        <table class="ui-table">
          <thead><tr><th class="num">Row</th><th>Column</th><th>Problem</th></tr></thead>
          <tbody><tr v-for="(p, i) in result.problems.slice(0, FIRST)" :key="i"><td class="num">{{ p.row }}</td><td>{{ label(p.field) }}</td><td>{{ p.message }}</td></tr></tbody>
        </table>
      </div>
      <p v-if="result.problems.length + result.truncatedProblems > FIRST" class="ui-note more">And {{ result.problems.length + result.truncatedProblems - FIRST }} more, marked in the file.</p>
    </section>

    <section v-if="passed" ref="answer" class="ui-card" aria-labelledby="ready" role="status">
      <h2 id="ready">{{ plural(result!.summary.validRows, 'student') }} ready to import</h2>
      <p class="ui-note">No mistakes found. Nothing has been saved yet.</p>
      <template v-if="warnings.length">
        <h3>Check these first</h3>
        <ul class="ui-rows warnings"><li v-for="(w, i) in warnings" :key="i"><div>Row {{ w.row }}: {{ w.message }}</div></li></ul>
      </template>
      <div class="ui-actions">
        <button type="button" class="ui-btn" :disabled="run.isPending.value" @click="run.mutate('import')"><Upload :size="16" /> {{ run.isPending.value ? 'Importing…' : `Import ${plural(result!.summary.validRows, 'student')}` }}</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.drop { display: flex; align-items: center; gap: 16px; padding: 22px; border: 2px dashed #c9cfee; border-radius: 16px; color: var(--slate); font-size: 0.95rem; line-height: 1.5; cursor: pointer; }
.drop strong { color: var(--ink); overflow-wrap: anywhere; }
.drop svg { flex: none; color: var(--indigo); }
.drop:hover { background: var(--indigo-50); }
.drop:focus-within { outline: 3px solid var(--saffron); outline-offset: 2px; }
.paste { margin-top: 14px; }
.paste summary { color: var(--indigo); font-weight: 600; font-size: 0.92rem; cursor: pointer; }
.paste label { margin-top: 10px; }
.pick { display: flex; align-items: center; gap: 8px; font-size: 0.9rem; font-weight: 600; }
h3 { margin: 22px 0 6px; font: 700 1rem/1.3 var(--font-head); color: var(--ink); }
td { white-space: nowrap; }
[aria-label='Problems'] td:last-child { white-space: normal; min-width: 240px; }
.more { margin-top: 10px; }
.warnings { max-height: 320px; overflow-y: auto; font-size: 0.95rem; line-height: 1.5; }
</style>
