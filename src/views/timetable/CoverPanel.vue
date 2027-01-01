<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { timetable } from '../../api/endpoints'
import { clock, problemText, shortDay } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

const queryClient = useQueryClient()
const route = useRoute()
const picked = ref(typeof route.query.date === 'string' ? route.query.date : '')
const day = useQuery({
  queryKey: computed(() => ['timetable', 'cover', picked.value]),
  queryFn: () => timetable.cover(picked.value || undefined),
})
/** Every day still short of someone, so nobody has to look day by day. */
const open = useQuery({ queryKey: ['timetable', 'cover-open'], queryFn: timetable.coverOpen, retry: false })
const date = computed(() => picked.value || day.data.value?.date || '')

const problem = ref('')
const set = useMutation({
  mutationFn: (v: { entryId: string; staffId: string | null }) => timetable.setCover({ ...v, date: day.data.value!.date }),
  onSuccess: () => (problem.value = ''),
  onError: (e) => (problem.value = problemText(e)),
  onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['timetable'] }), queryClient.invalidateQueries({ queryKey: ['dashboard'] })]),
})
</script>

<template>
  <section class="ui-card">
    <div class="ui-card-head">
      <h2>{{ date ? `Classes without their teacher, ${shortDay(date)}` : 'Classes without their teacher' }}</h2>
      <label class="pick">Day <input :value="date" type="date" class="ui-select" @change="picked = ($event.target as HTMLInputElement).value" /></label>
    </div>
    <p class="ui-note">Teachers on approved leave, or marked absent on the staff register. <RouterLink to="/app/leave">See leave requests</RouterLink></p>
    <div v-if="open.data.value?.data.length" class="ui-tabs" role="group" aria-label="Days that still need cover">
      <button v-for="d in open.data.value.data" :key="d.date" type="button" :aria-pressed="d.date === date" @click="picked = d.date">{{ shortDay(d.date) }}: {{ d.periods }} {{ d.periods === 1 ? 'period' : 'periods' }}</button>
    </div>
    <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
    <LoadingPanel v-if="day.isPending.value" :rows="3" />
    <ErrorPanel v-else-if="day.isError.value" :error="day.error.value" @retry="day.refetch()" />
    <p v-else-if="day.data.value?.holiday" class="ui-note">Holiday: {{ day.data.value.holiday }}. No classes.</p>
    <p v-else-if="!day.data.value?.data.length" class="ui-done">Every class has its teacher on this day.</p>
    <ul v-else class="ui-rows">
      <li v-for="c in day.data.value.data" :key="c.entryId">
        <div>
          <strong>{{ c.periodName }} ({{ clock(c.startTime) }}), {{ c.className }} {{ c.sectionName }}</strong>
          <small>{{ c.subjectName }}. {{ c.awayName }} is away</small>
        </div>
        <span v-if="!c.coverId" class="ui-chip ui-chip--warn">No cover</span>
        <select class="ui-select" :aria-label="`Cover for ${c.className} ${c.sectionName}, ${c.periodName}`" :value="c.coverId ?? ''" :disabled="set.isPending.value"
          @change="set.mutate({ entryId: c.entryId, staffId: ($event.target as HTMLSelectElement).value || null })">
          <option value="">{{ c.free.length || c.coverId ? 'Choose who covers…' : 'Nobody is free' }}</option>
          <option v-if="c.coverId" :value="c.coverId">{{ c.coverName }}</option>
          <option v-for="t in c.free" :key="t.id" :value="t.id">{{ t.name }}</option>
        </select>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.pick { display: inline-flex; align-items: center; gap: 10px; color: var(--slate); font-size: 0.92rem; }
</style>
