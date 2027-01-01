<script setup lang="ts">
import { computed, ref } from 'vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { lessonPlans } from '../../api/endpoints'
import { problemText, shortDay } from '../../lib/format'
import { PLAN_STATUS } from '../../lib/lesson-plans'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import WeekPicker from '../../components/WeekPicker.vue'
import type { LessonPlan, SchoolPlans } from '../../api/types'

const queryClient = useQueryClient()
const week = ref('')
const list = useQuery({
  queryKey: ['lesson-plans', 'school', week],
  queryFn: () => lessonPlans.school(week.value || undefined),
  placeholderData: keepPreviousData,
})
const page = computed(() => list.data.value)
const sent = computed(() => (page.value?.data ?? []).filter((r) => r.plan).length)
type Row = Pick<SchoolPlans['data'][number], 'className' | 'sectionName' | 'subjectName'>
const label = (r: Row) => `${r.className} ${r.sectionName}, ${r.subjectName}`

const done = ref('')
const problem = ref('')
const asking = ref<{ plan: LessonPlan; label: string } | null>(null)
const note = ref('')

const review = useMutation({
  mutationFn: ({ plan, approve }: { plan: LessonPlan; approve: boolean; label: string }) =>
    lessonPlans.review(plan.id, { approve, version: plan.version, ...(approve ? {} : { note: note.value.trim() }) }),
  onMutate: () => { done.value = ''; problem.value = '' },
  onSuccess: (_, { approve, label }) => {
    done.value = approve ? `Approved: ${label}.` : `Sent back to the teacher: ${label}.`
    asking.value = null
  },
  onError: (e) => (problem.value = problemText(e)),
  // Also after a refusal: the teacher may have changed it meanwhile.
  onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['lesson-plans'] }), queryClient.invalidateQueries({ queryKey: ['dashboard'] })]),
})
function ask(plan: LessonPlan, name: string) {
  note.value = ''
  problem.value = ''
  done.value = ''
  asking.value = { plan, label: name }
}
</script>

<template>
  <LoadingPanel v-if="list.isPending.value" :rows="4" label="Loading lesson plans…" />
  <ErrorPanel v-else-if="list.isError.value" :error="list.error.value" context="Could not load lesson plans" @retry="list.refetch()" />
  <div v-else-if="page" class="ui-stack">
    <section class="ui-card" aria-labelledby="to-read">
      <div class="ui-card-head"><h2 id="to-read">Waiting for your answer</h2></div>
      <p v-if="done" class="ui-done" role="status">{{ done }}</p>
      <p v-if="problem && !asking" class="ui-problem" role="alert">{{ problem }}</p>
      <p v-if="!page.waiting.length" class="ui-note">No plans are waiting.</p>
      <ul v-else class="ui-rows ui-rows--tall">
        <li v-for="p in page.waiting" :key="p.id">
          <div>
            <strong>{{ label(p) }}</strong>
            <small>{{ p.writtenBy }}, week of {{ shortDay(p.weekStart) }}</small>
            <p class="topic">{{ p.topic }}</p>
            <p v-if="p.how" class="how">{{ p.how }}</p>
            <p v-if="p.note" class="how">You asked before: {{ p.note }}</p>
          </div>
          <button type="button" class="ui-btn ui-btn--small" :disabled="review.isPending.value" :aria-label="`Approve ${label(p)}`" @click="review.mutate({ plan: p, approve: true, label: label(p) })">Approve</button>
          <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Ask for a change to ${label(p)}`" @click="ask(p, label(p))">Ask for a change</button>
        </li>
      </ul>
    </section>

    <section class="ui-card" aria-labelledby="all-classes">
      <div class="ui-card-head"><h2 id="all-classes">All classes</h2></div>
      <WeekPicker :week="page.week" :this-week="page.thisWeek" @change="week = $event" />
      <p v-if="!page.data.length" class="ui-note">No teacher is assigned to a class and subject yet. Assign one under Staff first.</p>
      <template v-else>
        <p class="ui-note">{{ sent }} of {{ page.data.length }} sent.</p>
        <ul class="ui-rows ui-rows--tall">
          <li v-for="r in page.data" :key="`${r.sectionId} ${r.subjectId}`">
            <div>
              <strong>{{ label(r) }}</strong>
              <small>{{ r.teachers }}</small>
              <details v-if="r.plan">
                <summary>{{ r.plan.topic }}</summary>
                <p class="how">{{ r.plan.how || 'Nothing more was written.' }}</p>
                <p v-if="r.plan.note" class="how">You wrote: {{ r.plan.note }}</p>
              </details>
            </div>
            <span class="ui-chip" :class="r.plan && PLAN_STATUS[r.plan.status].chip">{{ !r.plan ? 'Not sent' : r.plan.status === 'sent' ? 'Waiting for you' : r.plan.status === 'returned' ? 'Sent back' : 'Approved' }}</span>
            <button v-if="r.plan?.status === 'approved'" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Ask for a change to ${label(r)}`" @click="ask(r.plan, label(r))">Ask for a change</button>
          </li>
        </ul>
      </template>
    </section>

    <AppDialog v-if="asking" title="Ask for a change" @close="asking = null">
      <form class="ui-form" @submit.prevent="review.mutate({ plan: asking.plan, approve: false, label: asking.label })">
        <p class="ui-note">{{ asking.label }}: {{ asking.plan.topic }}</p>
        <label class="ui-field wide">What should change? The teacher will see this.<textarea v-model="note" required minlength="3" maxlength="500"></textarea></label>
        <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="asking = null">Cancel</button>
          <button class="ui-btn" :disabled="note.trim().length < 3 || review.isPending.value">Send back</button>
        </div>
      </form>
    </AppDialog>
  </div>
</template>

<style scoped>
.topic { margin: 6px 0 0; color: var(--ink); overflow-wrap: anywhere; }
.how { margin: 4px 0 0; color: var(--slate); font-size: 0.94rem; line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
details { margin-top: 6px; }
summary { color: var(--indigo); font-weight: 600; cursor: pointer; overflow-wrap: anywhere; }
summary:focus-visible { outline: 3px solid var(--saffron); outline-offset: 2px; border-radius: 6px; }
</style>
