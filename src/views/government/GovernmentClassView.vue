<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Download } from 'lucide-vue-next'
import { government } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { plural } from '../../lib/format'
import { answers, isoDay, listSheet, studentSheet } from '../../lib/government'
import { saveWorkbook } from '../../lib/xlsx'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { GovernmentField, GovernmentStudent } from '../../api/types'

const route = useRoute()
const queryClient = useQueryClient()
const sectionId = computed(() => String(route.params.sectionId))
const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['government', 'class', sectionId.value]),
  queryFn: () => government.students(sectionId.value),
})
const title = computed(() => {
  const s = data.value?.data[0]
  return s ? `${s.className} ${s.sectionName}` : 'Class'
})
const classes = useQuery({ queryKey: ['government', 'classes'], queryFn: government.classes })
const cbse = computed(() => classes.data.value?.data.find((c) => c.sectionId === sectionId.value)?.cbse ?? false)

const onlyGaps = ref(false)
const shown = computed(() => (data.value?.data ?? []).filter((s) => !onlyGaps.value || s.missing.length))
const label = (key: string) => data.value!.fields.find((f) => f.key === key)?.label ?? key
function gaps(s: GovernmentStudent) {
  const names = s.missing.map((k) => label(k).replace(/^./, (c) => (/^(PIN|Antyodaya)/.test(label(k)) ? c : c.toLowerCase())))
  return names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')
}

const files = useMutation({
  mutationFn: async (kind: 'sheet' | 'cbse') => {
    if (kind === 'cbse') {
      const r = await government.cbse(sectionId.value)
      saveWorkbook(`CBSE list ${title.value}`, listSheet('CBSE', r.columns, r.rows))
    } else {
      const r = await government.students(sectionId.value, true)
      saveWorkbook(`Government records ${title.value}`, studentSheet(r.fields, r.data))
    }
  },
})

// ------------------------------------------------------------- one student

const GROUPS = [['student', 'The student'], ['family', 'Family and home'], ['school', 'School']] as const
const editing = ref<GovernmentStudent | null>(null)
const form = ref<Record<string, string>>({})
const wrong = ref<Record<string, string>>({})
const failed = ref('')

function edit(s: GovernmentStudent) {
  form.value = Object.fromEntries(data.value!.fields.map((f) => [f.key, f.date ? isoDay(s.cells[f.key] ?? '') : s.cells[f.key] ?? '']))
  wrong.value = {}
  failed.value = ''
  editing.value = s
}
// Opened from the student's own page.
let opened = false
watch(data, (d) => {
  const s = d?.data.find((x) => x.id === route.query.student)
  if (s && !opened) edit(s)
  if (d) opened = true
}, { immediate: true })

/** A question that follows from a "yes" waits for it. */
const AFTER: Record<string, string> = { antyodaya: 'belowPovertyLine', impairment: 'specialNeeds', disabilityCertificate: 'specialNeeds', disabilityPercent: 'disabilityCertificate' }
const asked = (f: GovernmentField): boolean => {
  const first = AFTER[f.key]
  return f.editable && !editing.value!.locked.includes(f.key) && (!first || (form.value[first] === '1-Yes' && (!AFTER[first] || form.value[AFTER[first]!] === '1-Yes')))
}

const save = useMutation({
  mutationFn: () => {
    const s = editing.value!
    const row: Record<string, unknown> = { _id: s.id }
    for (const f of data.value!.fields) {
      const was = f.date ? isoDay(s.cells[f.key] ?? '') : s.cells[f.key] ?? ''
      if (asked(f) && (form.value[f.key] ?? '').trim() !== was) row[f.key] = form.value[f.key]
    }
    return Object.keys(row).length > 1 ? government.save([row], { dryRun: false, blank: 'clear' }) : Promise.resolve(null)
  },
  onMutate: () => { wrong.value = {}; failed.value = '' },
  onSuccess: async (r) => {
    if (r?.problems.length) {
      wrong.value = Object.fromEntries(r.problems.map((p) => [p.field, p.message]))
      failed.value = 'Nothing is saved yet. Put the marked answers right first.'
      return
    }
    editing.value = null
    if (r) await Promise.all([queryClient.invalidateQueries({ queryKey: ['government'] }), queryClient.invalidateQueries({ queryKey: ['students'] })])
  },
  onError: (e) => (failed.value = e instanceof ApiError ? e.message : 'Could not save. Try again.'),
})
</script>

<template>
  <RouterLink to="/app/government" class="ui-back"><ArrowLeft :size="16" /> Government records</RouterLink>
  <LoadingPanel v-if="isPending" :rows="5" label="Loading students…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not load this class" @retry="refetch" />
  <template v-else-if="data">
    <div class="ui-head">
      <div>
        <h1>{{ title }}</h1>
        <p>{{ plural(data.data.length, 'student') }}, {{ data.data.filter((s) => !s.missing.length).length }} ready for {{ data.form.split(' ')[0] }}.</p>
      </div>
      <button v-if="cbse" type="button" class="ui-btn ui-btn--quiet" :disabled="files.isPending.value" @click="files.mutate('cbse')"><Download :size="17" /> CBSE list</button>
      <button type="button" class="ui-btn ui-btn--quiet" :disabled="files.isPending.value" @click="files.mutate('sheet')"><Download :size="17" /> UDISE+ sheet</button>
    </div>
    <p v-if="files.isError.value" class="ui-problem" role="alert">The file could not be made. Try again.</p>

    <section class="ui-card">
      <label class="ui-check"><input v-model="onlyGaps" type="checkbox" /> Only students with gaps</label>
      <p v-if="!shown.length" class="ui-note">{{ data.data.length ? 'Every student is ready.' : 'No students in this class.' }}</p>
      <ul v-else class="ui-rows ui-rows--tall">
        <li v-for="s in shown" :key="s.id">
          <div>
            <strong>{{ s.name }}</strong>
            <small>{{ s.cells.admissionNo }}<template v-if="s.cells.pen">, PEN {{ s.cells.pen }}</template></small>
            <small v-if="s.missing.length" class="gaps">Missing: {{ gaps(s) }}</small>
          </div>
          <span v-if="!s.missing.length" class="ui-chip ui-chip--good">Ready</span>
          <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Fill in ${s.name}`" @click="edit(s)">{{ s.missing.length ? 'Fill in' : 'Change' }}</button>
        </li>
      </ul>
    </section>

    <AppDialog v-if="editing" :title="editing.name" @close="editing = null">
      <p class="ui-note">The name, class and mobile number are changed on <RouterLink :to="`/app/students/${editing.id}`">the student’s page</RouterLink>.</p>
      <form novalidate @submit.prevent="save.mutate()">
        <fieldset v-for="[group, name] in GROUPS" :key="group">
          <legend>{{ name }}</legend>
          <div class="ui-form">
            <template v-for="f in data.fields" :key="f.key">
              <label v-if="f.group === group && asked(f)" :class="['ui-field', { wide: f.key === 'address' }]">
                <span>{{ f.label }}<small v-if="editing.missing.includes(f.key) && !form[f.key]" class="needed"> (needed)</small></span>
                <select v-if="f.choices" v-model="form[f.key]" :aria-invalid="!!wrong[f.key]"><option value="">Not known</option><option v-for="a in answers(f)" :key="a" :value="a">{{ a.replace(/^\d+-/, '') }}</option></select>
                <input v-else v-model="form[f.key]" :type="f.date ? 'date' : 'text'" maxlength="300" autocomplete="off" :aria-invalid="!!wrong[f.key]" />
                <small v-if="wrong[f.key]" class="wrong">{{ wrong[f.key] }}</small>
                <small v-else-if="f.help" class="help">{{ f.help }}</small>
              </label>
            </template>
          </div>
        </fieldset>
        <p v-if="failed" class="ui-problem" role="alert">{{ failed }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="editing = null">Cancel</button>
          <button type="submit" class="ui-btn" :disabled="save.isPending.value">{{ save.isPending.value ? 'Saving…' : 'Save' }}</button>
        </div>
      </form>
    </AppDialog>
  </template>
</template>

<style scoped>
.gaps { display: block; }
.ui-note a { color: var(--indigo); }
.ui-form { align-items: start; }
fieldset { margin: 18px 0 0; padding: 0; border: 0; min-width: 0; }
legend { padding: 0; margin-bottom: 8px; font: 700 1rem/1.3 var(--font-head); color: var(--ink); }
.wide { grid-column: 1 / -1; }
.ui-field small { font-weight: 400; }
.needed, .wrong { color: var(--bad, #b42318); }
.wrong, .help { display: block; }
</style>
