<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { fees, school } from '../api/endpoints'
import { plural, problemText, rupees } from '../lib/format'
import type { TakenBack } from '../api/types'
import AppDialog from './AppDialog.vue'

/** Bills sent by mistake: for one student, a whole class, or a file of old dues. */
const props = withDefaults(defineProps<{
  plans?: { id: string; name: string; classLevelId?: string | null; oldDue?: boolean }[]
  student?: { id: string; name: string }
  /** Everything one file of old dues brought in. */
  file?: { at: string; name: string }
}>(), { plans: () => [], student: undefined, file: undefined })
const emit = defineEmits<{ close: [] }>()
const queryClient = useQueryClient()

const planId = ref(props.plans.length === 1 ? props.plans[0]!.id : '')
const sectionId = ref('')
const reason = ref('')
const problem = ref('')
const done = ref<TakenBack | null>(null)

const sections = useQuery({ queryKey: ['school', 'sections'], queryFn: () => school.sections(), enabled: !props.student && !props.file })
const classes = computed(() => (sections.data.value?.data ?? []).filter((s) => !props.plans[0]?.classLevelId || s.classId === props.plans[0].classLevelId))
const who = computed(() => (props.student ? { studentId: props.student.id } : { sectionId: sectionId.value }))
const ready = computed(() => Boolean(props.file || (planId.value && (props.student || sectionId.value))))
const send = (preview: boolean) => {
  const why = preview ? {} : { reason: reason.value.trim() }
  if (props.file) return fees.takeBackOldDues({ at: props.file.at, ...why }, preview)
  if (props.plans.find((p) => p.id === planId.value)?.oldDue) return fees.takeBackOldDues({ invoiceId: planId.value, ...why }, preview)
  return fees.takeBack(planId.value, { ...who.value, ...why }, preview)
}

const effect = useQuery({
  queryKey: computed(() => ['fees', 'take-back', props.file?.at ?? planId.value, who.value]),
  queryFn: () => send(true),
  enabled: computed(() => ready.value && !done.value),
  retry: false, staleTime: 0, gcTime: 0,
})
const names = (list: string[]) => (list.length > 8 ? `${list.slice(0, 8).join(', ')} and ${list.length - 8} more` : list.join(', '))
const keptText = (r: TakenBack) => (r.kept.length ? ` Already paying, so left as they are: ${names(r.kept)}.` : '')
const take = useMutation({
  mutationFn: () => send(false),
  onSuccess: async (r) => { done.value = r; await queryClient.invalidateQueries({ queryKey: ['fees'] }) },
  onError: (e) => (problem.value = problemText(e)),
})
</script>

<template>
  <AppDialog :title="file ? `Take back the old dues of ${file.name}` : student ? `Take a bill back from ${student.name}` : `Take back bills for ${plans[0]?.name}`" @close="emit('close')">
    <template v-if="done">
      <p class="ui-done" role="status">{{ plural(done.bills, 'bill') }} taken back, {{ rupees(done.amount) }} in all.{{ keptText(done) }}</p>
      <div class="ui-actions"><button type="button" class="ui-btn" @click="emit('close')">Done</button></div>
    </template>
    <form v-else class="ui-form" @submit.prevent="take.mutate()" @input="problem = ''">
      <p class="ui-note">For bills sent by mistake. They disappear for the family and are no longer owed. {{ file ? 'You can import the corrected file afterwards.' : 'You can bill the same plan again later.' }}</p>
      <label v-if="student && plans.length > 1" class="ui-field wide">{{ plans.some((p) => p.oldDue) ? 'Bill' : 'Fee plan' }}
        <select v-model="planId" required>
          <option value="" disabled>Choose…</option>
          <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
      </label>
      <p v-else-if="student" class="ui-note"><strong>{{ plans[0]?.name }}</strong></p>
      <label v-if="!student && !file" class="ui-field wide">Class
        <select v-model="sectionId" required>
          <option value="" disabled>Choose…</option>
          <option v-for="s in classes" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }}</option>
        </select>
      </label>
      <label class="ui-field wide">Reason<input v-model="reason" required minlength="3" maxlength="300" :placeholder="file ? 'Wrong file' : 'Sent to the wrong class'" /></label>
      <template v-if="ready">
        <p v-if="effect.isSuccess.value" :class="effect.data.value!.bills ? 'ui-done' : 'ui-problem'" role="status">
          {{ effect.data.value!.bills ? `${plural(effect.data.value!.bills, 'bill')} for ${plural(effect.data.value!.students, 'student')}, ${rupees(effect.data.value!.amount)} in all, will be taken back.` : 'Nothing can be taken back.' }}{{ keptText(effect.data.value!) }}
        </p>
        <p v-else-if="effect.isError.value" class="ui-problem" role="alert">{{ problemText(effect.error.value) }}</p>
      </template>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="emit('close')">Cancel</button>
        <button class="ui-btn ui-btn--danger" :disabled="!effect.data.value?.bills || reason.trim().length < 3 || take.isPending.value">Take back</button>
      </div>
    </form>
  </AppDialog>
</template>
