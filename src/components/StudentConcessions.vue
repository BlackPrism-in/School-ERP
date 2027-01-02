<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Plus } from 'lucide-vue-next'
import { fees } from '../api/endpoints'
import { can } from '../session'
import { effectText, offText } from '../lib/fees'
import { problemText } from '../lib/format'
import type { StudentFees } from '../api/types'
import AppDialog from './AppDialog.vue'

/** What this student pays less this year, and why. Every change is shown before it is saved. */
const props = defineProps<{ studentId: string; given: NonNullable<StudentFees['concessions']> }>()
type Given = (typeof props.given)[number]

const queryClient = useQueryClient()
const refresh = () => queryClient.invalidateQueries({ queryKey: ['fees'] })
const may = computed(() => can('fee.concession'))

const giving = ref(false)
const kinds = useQuery({ queryKey: ['fees', 'concessions'], queryFn: fees.concessions, enabled: giving })
const heads = useQuery({ queryKey: ['fees', 'heads'], queryFn: fees.heads, enabled: giving })
const offered = computed(() => kinds.data.value?.data.filter((c) => c.offered) ?? [])
const form = ref({ concessionId: '', feeHeadId: '', reason: '' })
const problem = ref('')
const choice = () => ({ concessionId: form.value.concessionId, ...(form.value.feeHeadId ? { feeHeadId: form.value.feeHeadId } : {}) })

/** Keyed by what is chosen, so the words always belong to what would be saved. */
const effect = useQuery({
  queryKey: computed(() => ['fees', 'concession-effect', props.studentId, form.value.concessionId, form.value.feeHeadId]),
  queryFn: () => fees.giveConcession(props.studentId, choice(), true),
  enabled: computed(() => giving.value && Boolean(form.value.concessionId)),
  retry: false, staleTime: 0, gcTime: 0,
})
function start() {
  form.value = { concessionId: '', feeHeadId: '', reason: '' }
  problem.value = ''
  giving.value = true
}
watch(() => [form.value.concessionId, form.value.feeHeadId], () => (problem.value = ''))
const give = useMutation({
  mutationFn: () => fees.giveConcession(props.studentId, { ...choice(), reason: form.value.reason.trim() }, false),
  onSuccess: async () => { giving.value = false; await refresh() },
  onError: (e) => (problem.value = problemText(e)),
})

const removing = ref<Given | null>(null)
const removeEffect = useQuery({
  queryKey: computed(() => ['fees', 'concession-effect', props.studentId, 'remove', removing.value?.id]),
  queryFn: () => fees.removeConcession(props.studentId, removing.value!.id, true),
  enabled: computed(() => Boolean(removing.value)),
  retry: false, staleTime: 0, gcTime: 0,
})
const removeProblem = ref('')
const remove = useMutation({
  mutationFn: () => fees.removeConcession(props.studentId, removing.value!.id, false),
  onSuccess: async () => { removing.value = null; await refresh() },
  onError: (e) => (removeProblem.value = problemText(e)),
})
</script>

<template>
  <article v-if="given.length || may" class="panel concessions">
    <div class="panel-head">
      <div><h3>Concessions this year</h3></div>
      <button v-if="may" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="start"><Plus :size="16" /> Give a concession</button>
    </div>
    <p v-if="!given.length" class="ui-note">None. This student pays the full fee.</p>
    <ul v-else class="ui-rows">
      <li v-for="c in given" :key="c.id">
        <div>
          <strong>{{ c.name }}, {{ offText(c) }}</strong>
          <small>{{ c.feeName ? `${c.feeName} only` : 'All fees' }}. {{ c.reason }}<template v-if="c.by"> (given by {{ c.by }})</template></small>
        </div>
        <button v-if="may" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Take away ${c.name}`" @click="removing = c; removeProblem = ''">Take away</button>
      </li>
    </ul>
  </article>

  <AppDialog v-if="giving" title="Give a concession" @close="giving = false">
    <p v-if="kinds.isSuccess.value && !offered.length" class="ui-note">No concessions yet. Add the ones your school gives under Fee setup first.</p>
    <form v-else class="ui-form" @submit.prevent="give.mutate()">
      <label class="ui-field">Concession
        <select v-model="form.concessionId" required>
          <option value="" disabled>Choose…</option>
          <option v-for="c in offered" :key="c.id" :value="c.id">{{ c.name }}, {{ offText(c) }}</option>
        </select>
      </label>
      <label class="ui-field">On
        <select v-model="form.feeHeadId">
          <option value="">All fees</option>
          <option v-for="h in heads.data.value?.data ?? []" :key="h.id" :value="h.id">{{ h.name }} only</option>
        </select>
      </label>
      <label class="ui-field wide">Reason<input v-model="form.reason" required minlength="3" maxlength="300" placeholder="Brother in Class 3" /></label>
      <p v-if="effect.isSuccess.value" class="ui-done" role="status">{{ effectText(effect.data.value!) }} New bills this year get it too.</p>
      <p v-else-if="effect.isError.value" class="ui-problem" role="alert">{{ problemText(effect.error.value) }}</p>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="giving = false">Cancel</button>
        <button class="ui-btn" :disabled="!effect.isSuccess.value || form.reason.trim().length < 3 || give.isPending.value">Give concession</button>
      </div>
    </form>
  </AppDialog>

  <AppDialog v-if="removing" :title="`Take away ${removing.name}?`" @close="removing = null">
    <p v-if="removeEffect.isSuccess.value" class="ui-note" role="status">{{ effectText(removeEffect.data.value!) }}</p>
    <p v-else-if="removeEffect.isError.value" class="ui-problem" role="alert">{{ problemText(removeEffect.error.value) }}</p>
    <p v-if="removeProblem" class="ui-problem" role="alert">{{ removeProblem }}</p>
    <div class="ui-actions">
      <button type="button" class="ui-btn ui-btn--quiet" @click="removing = null">Keep it</button>
      <button type="button" class="ui-btn ui-btn--danger" :disabled="!removeEffect.isSuccess.value || remove.isPending.value" @click="remove.mutate()">Take away</button>
    </div>
  </AppDialog>
</template>

<style scoped>
.concessions { margin-top: 18px; }
</style>
