<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { exams } from '../../api/endpoints'
import type { Permission } from '../../api/types'
import { can } from '../../session'
import { problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'

/** What can be done with an exam next, here and on the list. */
const props = defineProps<{
  exam: { id: string; name: string; status: string; marksMissing?: number; marksEntered?: number }
}>()
const emit = defineEmits<{ problem: [string]; deleted: [] }>()
const queryClient = useQueryClient()

type Step = { to: string; label: string; permission: Permission }

/** Mirrors the server state machine so the UI never offers an illegal hop. */
const STEPS: Record<string, Step[]> = {
  draft: [{ to: 'scheduled', label: 'Schedule', permission: 'exam.configure' }],
  scheduled: [{ to: 'mark_entry', label: 'Open mark entry', permission: 'exam.configure' }],
  mark_entry: [{ to: 'moderation', label: 'Close entry', permission: 'exam.moderate' }],
  moderation: [
    { to: 'mark_entry', label: 'Reopen entry', permission: 'exam.configure' },
    { to: 'published', label: 'Publish results', permission: 'exam.publish' },
  ],
  published: [{ to: 'locked', label: 'Lock', permission: 'exam.publish' }],
}
const DELETE: Step = { to: 'delete', label: 'Delete', permission: 'exam.configure' }

const steps = computed(() => [
  ...(STEPS[props.exam.status] ?? []),
  ...(props.exam.marksEntered === 0 ? [DELETE] : []),
].filter((s) => can(s.permission)))

const missing = computed(() => props.exam.marksMissing ?? 0)
const missingText = computed(() => (missing.value === 1 ? '1 mark is' : `${missing.value} marks are`) + ' still missing.')

/** Only for the steps that can't be taken back, or that leave work undone. */
function question(step: Step): string | null {
  if (step.to === 'delete') return 'The exam and its papers are removed. No marks have been entered.'
  if (step.to === 'published') return 'Families of this class see the results straight away. This can’t be undone.'
  if (step.to === 'locked') return 'Nobody can change these marks or results again. This can’t be undone.'
  if (step.to === 'moderation' && missing.value) return `${missingText.value} Teachers can’t enter marks after this unless you reopen it.`
  return null
}

const asking = ref<Step | null>(null)
const go = useMutation({
  mutationFn: async (step: Step) => {
    await (step.to === 'delete' ? exams.remove(props.exam.id) : exams.setStatus(props.exam.id, step.to))
  },
  onMutate: () => emit('problem', ''),
  onSuccess: async (_, step) => {
    if (step.to === 'delete') emit('deleted')
    await queryClient.invalidateQueries({ queryKey: ['exams'], exact: step.to === 'delete' })
  },
  onError: (e) => emit('problem', problemText(e)),
  onSettled: () => (asking.value = null),
})

function take(step: Step) {
  if (question(step)) asking.value = step
  else go.mutate(step)
}
</script>

<template>
  <div v-if="steps.length" class="steps">
    <button
      v-for="s in steps" :key="s.to" type="button" :class="['mini', { danger: s.to === 'delete' }]"
      :disabled="go.isPending.value" @click="take(s)"
    >{{ s.label }}</button>

    <AppDialog v-if="asking" :title="`${asking.label}: ${exam.name}?`" @close="asking = null">
      <p class="ui-note">{{ question(asking) }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="asking = null">Cancel</button>
        <button
          type="button" :class="['ui-btn', { 'ui-btn--danger': asking.to === 'delete' }]"
          :disabled="go.isPending.value" @click="go.mutate(asking)"
        >{{ asking.label }}</button>
      </div>
    </AppDialog>
  </div>
</template>

<style scoped>
.steps { display: flex; flex-wrap: wrap; gap: 8px; }
.mini { padding: 8px 14px; border: 1px solid var(--line); border-radius: 9px; background: none; color: inherit; font: inherit; font-size: 0.86rem; font-weight: 600; cursor: pointer; }
.mini:hover { background: var(--indigo-50); }
.mini:disabled { opacity: 0.5; cursor: default; }
.mini.danger { color: #b91c1c; }
</style>
