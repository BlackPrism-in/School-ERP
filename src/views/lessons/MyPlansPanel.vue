<script setup lang="ts">
import { computed, ref } from 'vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { lessonPlans } from '../../api/endpoints'
import { plural, problemText, shortDay } from '../../lib/format'
import { PLAN_STATUS } from '../../lib/lesson-plans'
import { can } from '../../session'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import WeekPicker from '../../components/WeekPicker.vue'
import type { MyPlanRow } from '../../api/types'

const queryClient = useQueryClient()
const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['lesson-plans'] }), queryClient.invalidateQueries({ queryKey: ['dashboard'] })])

const week = ref('')
const list = useQuery({
  queryKey: ['lesson-plans', 'mine', week],
  queryFn: () => lessonPlans.mine(week.value || undefined),
  placeholderData: keepPreviousData,
})
const page = computed(() => list.data.value)
const label = (r: MyPlanRow) => `${r.className} ${r.sectionName}, ${r.subjectName}`
/** A plan can still be changed until it is sent, and again if it comes back. */
const open = (r: MyPlanRow) => r.plan?.status === 'draft' || r.plan?.status === 'returned'
const office = computed(() => can('staff.write'))

// ------------------------------------------------------------------ write

const writing = ref<MyPlanRow | null>(null)
const form = ref({ topic: '', how: '', also: [] as string[] })
const problem = ref('')
const done = ref('')

/** Classes that learn the same subject and have no plan yet. */
const others = computed(() => {
  const r = writing.value
  return r && !r.plan ? (page.value?.data ?? []).filter((o) => o.subjectId === r.subjectId && o.sectionId !== r.sectionId && !o.plan) : []
})

function start(r: MyPlanRow) {
  form.value = { topic: r.plan?.topic ?? '', how: r.plan?.how ?? '', also: [] }
  problem.value = ''
  done.value = ''
  writing.value = r
}

const save = useMutation({
  mutationFn: async (send: boolean) => {
    const r = writing.value!
    const text = { topic: form.value.topic.trim(), how: form.value.how.trim(), send }
    if (r.plan) await lessonPlans.update(r.plan.id, text)
    else await lessonPlans.create({ ...text, week: page.value!.week, subjectId: r.subjectId, sectionIds: [r.sectionId, ...form.value.also] })
  },
  onSuccess: async (_, send) => {
    done.value = !send ? 'Draft saved. The principal sees it once you send it.' : office.value ? 'Plan saved.' : 'Sent to the principal.'
    writing.value = null
    await refresh()
  },
  onError: (e) => (problem.value = problemText(e)),
})

// -------------------------------------------------------- take back, delete

const listError = ref('')
const act = useMutation({
  mutationFn: (job: () => Promise<unknown>) => job(),
  onMutate: () => { listError.value = ''; done.value = '' },
  onSuccess: () => { removing.value = null },
  onError: (e) => { removing.value = null; listError.value = problemText(e) },
  onSettled: refresh,
})
const removing = ref<MyPlanRow | null>(null)
</script>

<template>
  <LoadingPanel v-if="list.isPending.value" :rows="4" label="Loading lesson plans…" />
  <ErrorPanel v-else-if="list.isError.value" :error="list.error.value" context="Could not load lesson plans" @retry="list.refetch()" />
  <template v-else-if="page">
    <p v-if="!page.data.length" class="ui-card ui-note">You have no class and subject yet. The office adds them under Staff.</p>
    <template v-else>
      <WeekPicker :week="page.week" :this-week="page.thisWeek" @change="week = $event; done = ''; listError = ''" />
      <p v-if="done" class="ui-done told" role="status">{{ done }}</p>
      <p v-if="listError" class="ui-problem told" role="alert">{{ listError }}</p>
      <section class="ui-card" aria-label="My plans for the week">
        <ul class="ui-rows ui-rows--tall">
          <li v-for="r in page.data" :key="`${r.sectionId} ${r.subjectId}`">
            <div>
              <strong>{{ label(r) }}</strong>
              <small v-if="r.periods">{{ plural(r.periods, 'period') }} a week</small>
              <template v-if="r.plan">
                <p class="topic">{{ r.plan.topic }}</p>
                <p v-if="r.plan.how" class="how">{{ r.plan.how }}</p>
                <p v-if="r.plan.note && r.plan.status !== 'approved'" class="note">Principal: {{ r.plan.note }}</p>
              </template>
              <small v-else-if="r.before">Last plan, {{ shortDay(r.before.weekStart) }}: {{ r.before.topic }}</small>
            </div>
            <span v-if="r.plan" class="ui-chip" :class="PLAN_STATUS[r.plan.status].chip">{{ PLAN_STATUS[r.plan.status].label }}</span>
            <button v-if="!r.plan && page.canWrite" type="button" class="ui-btn ui-btn--small" :aria-label="`Write a plan for ${label(r)}`" @click="start(r)">Write plan</button>
            <span v-else-if="!r.plan" class="ui-chip">No plan</span>
            <template v-else-if="open(r)">
              <button type="button" class="ui-btn ui-btn--small" :aria-label="`Open the plan for ${label(r)}`" @click="start(r)">{{ r.plan.status === 'returned' ? 'Change' : 'Open' }}</button>
              <button type="button" class="ui-btn ui-btn--danger ui-btn--small" :aria-label="`Delete the plan for ${label(r)}`" @click="removing = r">Delete</button>
            </template>
            <button v-else-if="r.plan.status === 'sent'" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="act.isPending.value" :aria-label="`Take back the plan for ${label(r)}`" @click="act.mutate(() => lessonPlans.takeBack(r.plan!.id))">Take back</button>
          </li>
        </ul>
      </section>
    </template>

    <AppDialog v-if="writing" :title="label(writing)" @close="writing = null">
      <form class="ui-form" @submit.prevent="save.mutate(true)">
        <p class="ui-note">Week of {{ shortDay(page.week) }}<template v-if="writing.before">. Before this: {{ writing.before.topic }}</template></p>
        <p v-if="writing.plan?.note" class="note">Principal: {{ writing.plan.note }}</p>
        <label class="ui-field wide">What they will learn<input v-model="form.topic" required maxlength="200" placeholder="Fractions: adding and taking away" /></label>
        <label class="ui-field wide">How you will teach it (optional)<textarea v-model="form.how" maxlength="3000" placeholder="Pages, activities, a test"></textarea></label>
        <fieldset v-if="others.length" class="wide also">
          <legend>Use the same plan for</legend>
          <label v-for="o in others" :key="o.sectionId" class="ui-check"><input v-model="form.also" type="checkbox" :value="o.sectionId" />{{ o.className }} {{ o.sectionName }}</label>
        </fieldset>
        <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" :disabled="!form.topic.trim() || save.isPending.value" @click="save.mutate(false)">Save draft</button>
          <button class="ui-btn" :disabled="!form.topic.trim() || save.isPending.value">{{ office ? 'Save plan' : 'Send to the principal' }}</button>
        </div>
      </form>
    </AppDialog>

    <AppDialog v-if="removing" title="Delete this plan?" @close="removing = null">
      <p class="ui-note">{{ label(removing) }}: “{{ removing.plan?.topic }}”</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="removing = null">Keep it</button>
        <button type="button" class="ui-btn ui-btn--danger" :disabled="act.isPending.value" @click="act.mutate(() => lessonPlans.remove(removing!.plan!.id))">Delete</button>
      </div>
    </AppDialog>
  </template>
</template>

<style scoped>
.told { margin: 0 0 14px; }
.topic { margin: 6px 0 0; color: var(--ink); overflow-wrap: anywhere; }
.how { margin: 4px 0 0; color: var(--slate); font-size: 0.94rem; line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
.note { margin: 8px 0 0; padding: 8px 12px; border-radius: 12px; background: var(--rose-50); color: #9f1239; font-size: 0.92rem; overflow-wrap: anywhere; }
.also { display: flex; flex-wrap: wrap; gap: 10px 20px; margin: 0; padding: 0; border: 0; }
.also legend { margin-bottom: 8px; font-size: 0.9rem; font-weight: 600; }
</style>
