<script setup lang="ts">
import { ref, watch } from 'vue'
import { Download, FileSpreadsheet } from 'lucide-vue-next'
import { plural } from '../../lib/format'
import { hasMarks, marksRows, readMarks, type Filled, type MarkDraft, type Paper } from '../../lib/marks-sheet'
import { readSheets, saveWorkbook } from '../../lib/xlsx'

const props = defineProps<{ paper: Paper; draft: Record<string, MarkDraft> }>()
const emit = defineEmits<{ fill: [marks: Record<string, MarkDraft>] }>()

const problem = ref('')
const filled = ref<{ count: number; problems: Filled['problems'] } | null>(null)
watch(() => props.paper.title, () => { problem.value = ''; filled.value = null })

const download = () => saveWorkbook(props.paper.title.replace(/^Marks: /, 'Marks '), { name: 'Marks', ...marksRows(props.paper, props.draft) })

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  problem.value = ''
  filled.value = null
  try {
    const sheets = await readSheets(file)
    const { marks, problems } = readMarks((sheets.find((x) => hasMarks(x.lines, props.paper)) ?? sheets[0]!).lines, props.paper, props.draft)
    filled.value = { count: Object.keys(marks).length, problems }
    emit('fill', marks)
  } catch (e) {
    problem.value = e instanceof Error ? e.message : 'This file could not be read.'
  }
}
</script>

<template>
  <div class="excel">
    <div class="buttons">
      <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="download"><Download :size="16" /> Get this class in Excel</button>
      <label class="ui-btn ui-btn--quiet ui-btn--small">
        <FileSpreadsheet :size="16" aria-hidden="true" /> Fill in from Excel
        <input type="file" class="ui-sr" aria-label="Fill in from Excel" accept=".xlsx,.xlsm,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" @change="onFile" />
      </label>
    </div>
    <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
    <div v-if="filled" role="status">
      <p v-if="filled.count" class="ui-done">Filled in {{ plural(filled.count, 'student') }} below. Look them over, then press Save marks.</p>
      <p v-else-if="!filled.problems.length" class="ui-problem">There are no marks in this sheet yet.</p>
      <div v-if="filled.problems.length" class="ui-problem">
        <strong>{{ plural(filled.problems.length, 'row') }} not filled in:</strong>
        <ul><li v-for="p in filled.problems" :key="p.line">Row {{ p.line }}: {{ p.message }}</li></ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.excel { margin-bottom: 16px; }
.buttons { display: flex; flex-wrap: wrap; gap: 10px; }
label { cursor: pointer; }
label:focus-within { outline: 3px solid var(--saffron); outline-offset: 2px; }
ul { margin: 6px 0 0; padding-left: 20px; max-height: 260px; overflow-y: auto; }
</style>
