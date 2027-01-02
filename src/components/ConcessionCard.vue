<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Plus } from 'lucide-vue-next'
import { fees } from '../api/endpoints'
import { isAmount, offText } from '../lib/fees'
import { plural, problemText, rupees } from '../lib/format'
import type { Concession, ConcessionInput } from '../api/types'
import AppDialog from './AppDialog.vue'

/** The kinds of concession a school gives, and everyone who has one. */
const queryClient = useQueryClient()
const kinds = useQuery({ queryKey: ['fees', 'concessions'], queryFn: fees.concessions })
const given = useQuery({ queryKey: ['fees', 'concessions', 'given'], queryFn: fees.concessionsGiven, enabled: computed(() => kinds.isSuccess.value) })
const refresh = () => queryClient.invalidateQueries({ queryKey: ['fees'] })

const open = ref(false)
const editing = ref<Concession | null>(null)
const form = ref<ConcessionInput>({ name: '', type: 'percent', value: '', offered: true })
const problem = ref('')
function start(c?: Concession) {
  editing.value = c ?? null
  form.value = c ? { name: c.name, type: c.type, value: String(Number(c.value)), offered: c.offered } : { name: '', type: 'percent', value: '', offered: true }
  problem.value = ''
  open.value = true
}
const ok = computed(() => {
  const v = String(form.value.value)
  return Boolean(form.value.name.trim()) && isAmount(v) && Number(v) > 0 && (form.value.type === 'fixed' || Number(v) <= 100)
})
const save = useMutation({
  mutationFn: async () => {
    const input = { ...form.value, name: form.value.name.trim(), value: String(form.value.value) }
    if (editing.value) await fees.saveConcession(editing.value.id, input)
    else await fees.addConcession(input)
  },
  onSuccess: async () => { open.value = false; await refresh() },
  onError: (e) => (problem.value = problemText(e)),
})
</script>

<template>
  <!-- Not shown until the server knows about concessions. -->
  <section v-if="kinds.isSuccess.value" class="ui-card" aria-labelledby="concessions">
    <div class="ui-card-head">
      <h2 id="concessions">Concessions</h2>
      <button type="button" class="ui-btn ui-btn--small" @click="start()"><Plus :size="16" /> New concession</button>
    </div>
    <p v-if="!kinds.data.value?.data.length" class="ui-note">None yet. Name the ones your school gives, such as “Brother or sister, 10%”. Then open a student under Fees to give it.</p>
    <ul v-else class="ui-rows">
      <li v-for="c in kinds.data.value.data" :key="c.id">
        <div><strong>{{ c.name }}</strong><small>{{ offText(c) }}</small></div>
        <span v-if="!c.offered" class="ui-chip">Not offered now</span>
        <span class="ui-chip" :class="{ 'ui-chip--good': c.students }">{{ c.students ? plural(c.students, 'student') : 'Nobody yet' }}</span>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Change ${c.name}`" @click="start(c)">Change</button>
      </li>
    </ul>

    <details v-if="given.data.value?.data.length" class="given">
      <summary>{{ plural(given.data.value.data.length, 'student') }} with a concession this year</summary>
      <div class="ui-scroll" tabindex="0" role="region" aria-label="Students with a concession">
        <table class="ui-table">
          <thead><tr><th>Student</th><th>Class</th><th>Concession</th><th class="num">Taken off so far</th></tr></thead>
          <tbody>
            <tr v-for="s in given.data.value.data" :key="s.studentId">
              <td><RouterLink :to="`/app/fees?student=${s.studentId}`">{{ s.name }}</RouterLink><br /><small>{{ s.admissionNo }}</small></td>
              <td>{{ s.className }} {{ s.sectionName }}</td>
              <td><div v-for="(c, n) in s.concessions" :key="n">{{ c.name }}, {{ offText(c) }}{{ c.feeName ? ` ${c.feeName}` : '' }}<br /><small>{{ c.reason }}</small></div></td>
              <td class="num">{{ rupees(s.takenOff) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>

  <AppDialog v-if="open" :title="editing ? 'Change concession' : 'New concession'" @close="open = false">
    <form class="ui-form" @submit.prevent="save.mutate()">
      <label class="ui-field wide">Name<input v-model="form.name" required maxlength="80" placeholder="Brother or sister" /></label>
      <label class="ui-field">How it is worked out
        <select v-model="form.type" :disabled="Boolean(editing?.students)">
          <option value="percent">A percentage of each bill</option>
          <option value="fixed">A fixed amount for the year</option>
        </select>
      </label>
      <label class="ui-field">{{ form.type === 'percent' ? 'Percent off' : 'Amount off for the year (₹)' }}
        <input v-model="form.value" inputmode="decimal" required :disabled="Boolean(editing?.students)" />
      </label>
      <p v-if="form.type === 'fixed'" class="ui-note">It comes off the earliest unpaid bills until it is used up.</p>
      <p v-if="editing?.students" class="ui-note">{{ plural(editing.students, 'student') }} already {{ editing.students === 1 ? 'has' : 'have' }} this, so the amount stays. For a different amount, add a new concession.</p>
      <label v-if="editing" class="ui-check wide"><input v-model="form.offered" type="checkbox" /> Can be given to more students</label>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="open = false">Cancel</button>
        <button class="ui-btn" :disabled="!ok || save.isPending.value">Save concession</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.given { margin-top: 12px; border-top: 1px solid var(--line); padding-top: 12px; }
.given summary { padding: 6px 0; font-weight: 600; color: var(--indigo); cursor: pointer; }
.given summary:focus-visible { outline: 3px solid var(--saffron); border-radius: 6px; }
.given td a { color: var(--indigo); font-weight: 600; }
</style>
