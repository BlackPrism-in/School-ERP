<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Plus } from 'lucide-vue-next'
import { onboarding, school } from '../../api/endpoints'
import { fullDay, plural, problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { AcademicSession } from '../../api/types'

const queryClient = useQueryClient()
const sessions = useQuery({ queryKey: ['school', 'sessions'], queryFn: school.sessions })
const years = computed(() => [...(sessions.data.value?.data ?? [])].sort((a, b) => b.startDate.localeCompare(a.startDate)))
const current = computed(() => years.value.find((y) => y.isCurrent) ?? null)
const next = computed(() => [...years.value].reverse().find((y) => current.value && y.startDate > current.value.startDate) ?? null)

// -------------------------------------------------------------- new year

const adding = ref(false)
const form = ref({ name: '', startDate: '', endDate: '', copySections: true })
const addError = ref('')
/** A year later, for the form's starting values. */
function yearOn(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${Number(y) + 1}-${m}-${m === '02' && d === '29' ? '28' : d}`
}
function startAdd() {
  const c = current.value
  const startDate = c ? yearOn(c.startDate) : ''
  form.value = {
    name: startDate ? `${startDate.slice(0, 4)}-${String((Number(startDate.slice(2, 4)) + 1) % 100).padStart(2, '0')}` : '',
    startDate, endDate: c ? yearOn(c.endDate) : '', copySections: true,
  }
  addError.value = ''
  adding.value = true
}
const add = useMutation({
  mutationFn: () => school.createSession({ ...form.value, name: form.value.name.trim(), makeCurrent: !current.value }),
  onSuccess: async () => { adding.value = false; await queryClient.invalidateQueries({ queryKey: ['school'] }) },
  onError: (e) => (addError.value = problemText(e)),
})

// ------------------------------------------------------------- promotion

const fromSections = useQuery({
  queryKey: computed(() => ['school', 'sections', current.value?.id]),
  queryFn: () => school.sections({ sessionId: current.value!.id }),
  enabled: computed(() => Boolean(current.value && next.value)),
})
const toSections = useQuery({
  queryKey: computed(() => ['school', 'sections', next.value?.id]),
  queryFn: () => school.sections({ sessionId: next.value!.id }),
  enabled: computed(() => Boolean(next.value)),
})
const waiting = computed(() => (fromSections.data.value?.data ?? []).filter((s) => s.studentCount > 0))
const move = ref({ fromSectionId: '', toSectionId: '' })
const held = ref<Set<string>>(new Set())
const moveDone = ref('')
const moveError = ref('')
watch(move, () => { held.value = new Set(); moveError.value = '' }, { deep: true })

const plan = useQuery({
  queryKey: computed(() => ['promotion', move.value.fromSectionId, move.value.toSectionId]),
  queryFn: () => onboarding.promotePreview(move.value),
  enabled: computed(() => Boolean(move.value.fromSectionId && move.value.toSectionId)),
  staleTime: 0,
})
function toggle(id: string) {
  const s = new Set(held.value)
  if (!s.delete(id)) s.add(id)
  held.value = s
}
const moving = computed(() => (plan.data.value?.students.length ?? 0) - held.value.size)
const promote = useMutation({
  mutationFn: () => onboarding.promote({ ...move.value, retainStudentIds: [...held.value] }),
  onSuccess: async (r) => {
    const p = plan.data.value
    moveDone.value = `${plural(r.promoted, 'student')} moved to ${p?.target?.label}.${r.retained ? ` ${r.retained} held back.` : ''}`
    move.value = { fromSectionId: '', toSectionId: '' }
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['school'] }), queryClient.invalidateQueries({ queryKey: ['promotion'] })])
  },
  onError: (e) => (moveError.value = problemText(e)),
})

// ---------------------------------------------------------------- switch

const switching = ref<AcademicSession | null>(null)
const switchError = ref('')
const makeCurrent = useMutation({
  mutationFn: () => school.switchSession(switching.value!.id),
  onSuccess: async () => { switching.value = null; await queryClient.invalidateQueries() },
  onError: (e) => (switchError.value = problemText(e)),
})
</script>

<template>
  <RouterLink to="/app/setup" class="ui-back"><ArrowLeft :size="16" /> School setup</RouterLink>
  <div class="ui-head">
    <div>
      <h1>School year</h1>
      <p>At the end of the year: add the next one, move each class up, then switch over.</p>
    </div>
  </div>

  <LoadingPanel v-if="sessions.isPending.value" :rows="3" />
  <ErrorPanel v-else-if="sessions.isError.value" :error="sessions.error.value" @retry="sessions.refetch()" />
  <div v-else class="ui-stack">
    <section class="ui-card" aria-labelledby="years">
      <div class="ui-card-head">
        <h2 id="years">Years</h2>
        <button v-if="!next" type="button" class="ui-btn ui-btn--small" @click="startAdd"><Plus :size="16" /> Add {{ current ? 'next year' : 'a school year' }}</button>
      </div>
      <ul class="ui-rows">
        <li v-for="y in years" :key="y.id">
          <div><strong>{{ y.name }}</strong><small>{{ fullDay(y.startDate) }} to {{ fullDay(y.endDate) }}</small></div>
          <span v-if="y.isCurrent" class="ui-chip ui-chip--good">Current year</span>
          <template v-else>
            <span class="ui-chip">{{ current && y.startDate > current.startDate ? 'Coming up' : 'Finished' }}</span>
            <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Switch to ${y.name}`" @click="switchError = ''; switching = y">Switch to this year</button>
          </template>
        </li>
      </ul>
    </section>

    <section v-if="current && next" class="ui-card" aria-labelledby="move-up">
      <div class="ui-card-head"><h2 id="move-up">Move classes up to {{ next.name }}</h2></div>
      <p v-if="moveDone" class="ui-done" role="status">{{ moveDone }}</p>
      <p v-if="fromSections.isSuccess.value && !waiting.length" class="ui-note">Every class in {{ current.name }} has been moved.</p>
      <template v-else>
        <p class="ui-note">Students who are finishing school are not moved. Withdraw them on their own page. This cannot be undone.</p>
        <div class="ui-form">
          <label class="ui-field">From {{ current.name }}
            <select v-model="move.fromSectionId" @change="moveDone = ''">
              <option value="" disabled>Choose a class…</option>
              <option v-for="s in waiting" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }} ({{ s.studentCount }})</option>
            </select>
          </label>
          <label class="ui-field">Into {{ next.name }}
            <select v-model="move.toSectionId">
              <option value="" disabled>Choose a class…</option>
              <option v-for="s in toSections.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }}</option>
            </select>
            <small v-if="toSections.isSuccess.value && !toSections.data.value?.data.length">{{ next.name }} has no classes yet.</small>
          </label>
        </div>
      </template>
      <template v-if="move.fromSectionId && move.toSectionId">
        <p v-if="plan.isPending.value" class="ui-note">Checking…</p>
        <p v-else-if="plan.isError.value" class="ui-problem" role="alert">{{ problemText(plan.error.value) }}</p>
        <template v-else-if="plan.data.value">
          <p v-for="b in plan.data.value.blockers" :key="b" class="ui-problem" role="alert">{{ b }}</p>
          <template v-if="!plan.data.value.blockers.length">
            <p class="ui-note pick">Tick anyone who is being held back.</p>
            <ul class="names">
              <li v-for="s in plan.data.value.students" :key="s.studentId">
                <label class="ui-check"><input type="checkbox" :checked="held.has(s.studentId)" @change="toggle(s.studentId)" /> {{ s.name }}<small v-if="s.rollNo"> (roll {{ s.rollNo }})</small></label>
              </li>
            </ul>
            <div class="ui-actions">
              <button type="button" class="ui-btn" :disabled="promote.isPending.value" @click="promote.mutate()">
                {{ moving ? `Move ${plural(moving, 'student')} to ${plan.data.value.target?.label}` : 'Hold everyone back' }}
              </button>
            </div>
          </template>
          <p v-if="moveError" class="ui-problem" role="alert">{{ moveError }}</p>
        </template>
      </template>
    </section>
  </div>

  <AppDialog v-if="adding" :title="current ? 'Add next year' : 'Add a school year'" @close="adding = false">
    <form class="ui-form" @submit.prevent="add.mutate()">
      <label class="ui-field wide">Name<input v-model="form.name" required maxlength="40" /></label>
      <label class="ui-field">First day<input v-model="form.startDate" type="date" required /></label>
      <label class="ui-field">Last day<input v-model="form.endDate" type="date" required /></label>
      <label v-if="current" class="ui-check wide"><input v-model="form.copySections" type="checkbox" /> Copy this year’s classes and sections</label>
      <p v-if="current" class="ui-note">Nothing changes for teachers or parents until you switch to it.</p>
      <p v-if="addError" class="ui-problem" role="alert">{{ addError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="adding = false">Cancel</button>
        <button class="ui-btn" :disabled="!form.name.trim() || !form.startDate || !form.endDate || add.isPending.value">Add year</button>
      </div>
    </form>
  </AppDialog>

  <AppDialog v-if="switching" :title="`Switch the school to ${switching.name}?`" @close="switching = null">
    <p class="ui-note">Registers, homework, fees and exams will all use {{ switching.name }} from now on, for everyone.</p>
    <p v-if="waiting.length && switching.id === next?.id" class="ui-problem">{{ plural(waiting.length, 'class', 'classes') }} in {{ current?.name }} still {{ waiting.length === 1 ? 'has' : 'have' }} students who have not been moved up.</p>
    <p class="ui-note after">Afterwards, set class teachers, the timetable, fee plans and holidays for the new year. Until then teachers see no classes.</p>
    <p v-if="switchError" class="ui-problem" role="alert">{{ switchError }}</p>
    <div class="ui-actions">
      <button type="button" class="ui-btn ui-btn--quiet" @click="switching = null">Cancel</button>
      <button type="button" class="ui-btn" :disabled="makeCurrent.isPending.value" @click="makeCurrent.mutate()">Switch to {{ switching.name }}</button>
    </div>
  </AppDialog>
</template>

<style scoped>
.pick { margin-top: 16px; }
.names { list-style: none; margin: 0 0 14px; padding: 0; columns: 2 240px; }
.names li { padding: 7px 0; break-inside: avoid; }
.names small { color: var(--slate); }
.after { margin: 12px 0; }
</style>
