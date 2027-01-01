<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { school, staff, timetable } from '../../api/endpoints'
import { WEEKDAYS, problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import WeekTable from '../../components/WeekTable.vue'
import type { TimetableEntry } from '../../api/types'

const props = defineProps<{ editable: boolean }>()
const queryClient = useQueryClient()

const sections = useQuery({ queryKey: ['school', 'sections'], queryFn: () => school.sections() })
const sectionId = ref('')
watchEffect(() => {
  if (!sectionId.value) sectionId.value = sections.data.value?.data[0]?.id ?? ''
})
const section = computed(() => sections.data.value?.data.find((s) => s.id === sectionId.value))

const week = useQuery({
  queryKey: computed(() => ['timetable', 'section', sectionId.value]),
  queryFn: () => timetable.forSection(sectionId.value),
  enabled: computed(() => Boolean(sectionId.value)),
})
const periods = useQuery({ queryKey: ['school', 'periods'], queryFn: school.periods })
const editable = computed(() => props.editable)
const subjects = useQuery({ queryKey: ['school', 'subjects'], queryFn: school.subjects, enabled: editable })
const teachers = useQuery({ queryKey: ['staff', 'teachers'], queryFn: staff.teachers, enabled: editable })

const box = ref<{ weekday: number; period: { id: string; name: string }; entry: TimetableEntry | null } | null>(null)
const form = ref({ subjectId: '', staffId: '' })
const problem = ref('')
function open(weekday: number, period: { id: string; name: string }, entry: TimetableEntry | null) {
  form.value = { subjectId: entry?.subjectId ?? '', staffId: entry?.staffId ?? '' }
  problem.value = ''
  box.value = { weekday, period, entry }
}
const done = async () => {
  box.value = null
  await Promise.all([queryClient.invalidateQueries({ queryKey: ['timetable'] }), queryClient.invalidateQueries({ queryKey: ['staff'] })])
}
const save = useMutation({
  mutationFn: () => timetable.set({
    sectionId: sectionId.value, weekday: box.value!.weekday, periodId: box.value!.period.id,
    subjectId: form.value.subjectId, staffId: form.value.staffId || null,
  }),
  onSuccess: done,
  onError: (e) => (problem.value = problemText(e)),
})
const clear = useMutation({
  mutationFn: () => timetable.clear(box.value!.entry!.id),
  onSuccess: done,
  onError: (e) => (problem.value = problemText(e)),
})
</script>

<template>
  <LoadingPanel v-if="sections.isPending.value || periods.isPending.value" :rows="4" label="Loading timetable…" />
  <ErrorPanel v-else-if="sections.isError.value" :error="sections.error.value" @retry="sections.refetch()" />
  <section v-else class="ui-card">
    <p v-if="!sections.data.value?.data.length" class="ui-note">No classes yet.</p>
    <template v-else>
      <label class="pick">Class
        <select v-model="sectionId" class="ui-select">
          <option v-for="s in sections.data.value.data" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }}</option>
        </select>
      </label>
      <p v-if="!periods.data.value?.data.length" class="ui-note">
        The school day has no periods yet.
        <RouterLink v-if="editable" to="/app/setup">Add the bell times in School setup</RouterLink>
      </p>
      <LoadingPanel v-else-if="week.isPending.value" :rows="4" />
      <ErrorPanel v-else-if="week.isError.value" :error="week.error.value" @retry="week.refetch()" />
      <p v-else-if="!editable && !week.data.value?.data.length" class="ui-note">The office has not filled in this class yet.</p>
      <WeekTable v-else :entries="week.data.value!.data" :periods="periods.data.value.data" today="" :label="`Week of ${section?.className} ${section?.name}`">
        <template #default="{ entries, weekday, period }">
          <button v-if="editable" type="button" class="box" :class="{ empty: !entries.length }"
            :aria-label="`${WEEKDAYS[weekday - 1]} ${period.name}: ${entries[0]?.subjectName ?? 'empty'}`"
            @click="open(weekday, period, entries[0] ?? null)">
            <template v-if="entries[0]"><strong>{{ entries[0].subjectName }}</strong><small>{{ entries[0].staffName ?? 'No teacher yet' }}</small></template>
            <template v-else>Add</template>
          </button>
          <template v-else-if="entries[0]"><strong>{{ entries[0].subjectName }}</strong><br /><small>{{ entries[0].staffName }}</small></template>
        </template>
      </WeekTable>
    </template>
  </section>

  <AppDialog v-if="box" :title="`${WEEKDAYS[box.weekday - 1]}, ${box.period.name}`" @close="box = null">
    <form class="ui-form" @submit.prevent="save.mutate()">
      <label class="ui-field">Subject
        <select v-model="form.subjectId" required>
          <option value="" disabled>Choose…</option>
          <option v-for="s in subjects.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
      <label class="ui-field">Teacher
        <select v-model="form.staffId">
          <option value="">No teacher yet</option>
          <option v-for="t in teachers.data.value?.data ?? []" :key="t.id" :value="t.id">{{ t.firstName }} {{ t.lastName ?? '' }}</option>
        </select>
      </label>
      <p class="ui-note">The teacher can then take this class’s register, set homework and enter marks for this subject.</p>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <div class="ui-actions">
        <button v-if="box.entry" type="button" class="ui-btn ui-btn--danger" :disabled="clear.isPending.value" @click="clear.mutate()">Clear</button>
        <button type="button" class="ui-btn ui-btn--quiet" @click="box = null">Cancel</button>
        <button class="ui-btn" :disabled="!form.subjectId || save.isPending.value">Save</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.pick { display: inline-flex; align-items: center; gap: 10px; margin-bottom: 14px; color: var(--slate); font-size: 0.92rem; }
.box { display: block; width: 100%; min-height: 54px; padding: 7px 9px; border: 1px solid transparent; border-radius: 10px; background: none; color: var(--ink); font: 400 0.92rem var(--font-body); text-align: left; cursor: pointer; }
.box strong, .box small { display: block; }
.box:hover { background: var(--indigo-50); }
.box.empty { border: 1px dashed #c3cada; color: var(--slate); text-align: center; }
.box:focus-visible { outline: 3px solid var(--saffron); }
</style>
