<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { fees } from '../api/endpoints'
import { isAmount, paise } from '../lib/fees'
import { plural, problemText, rupees } from '../lib/format'

/** The school's one rule for paying late. */
const queryClient = useQueryClient()
const saved = useQuery({ queryKey: ['fees', 'fine-rule'], queryFn: fees.fineRule })
const form = ref({ type: 'none' as 'none' | 'fixed' | 'per_day', amount: '', max: '', graceDays: 0, includeLate: false })
watch(() => saved.data.value, (d) => {
  if (!d) return
  const r = d.rule
  form.value = { type: r?.type ?? 'none', amount: r ? String(Number(r.amount)) : '', max: r?.max ? String(Number(r.max)) : '', graceDays: r?.graceDays ?? 0, includeLate: false }
}, { immediate: true })

const grace = computed(() => Number(form.value.graceDays) || 0)
const ok = computed(() => {
  const f = form.value
  if (f.type === 'none') return true
  if (!isAmount(String(f.amount)) || !paise(f.amount)) return false
  return f.type === 'fixed' || (isAmount(String(f.max)) && paise(f.max) >= paise(f.amount))
})
const example = computed(() => {
  const f = form.value
  if (!ok.value || f.type === 'none') return ''
  const day = grace.value + 5
  const fine = f.type === 'fixed' ? paise(f.amount) : Math.min(paise(f.amount) * 5, paise(f.max))
  return `For example, a fee paid ${plural(day, 'day')} late gets a fine of ${rupees(fine / 100)}.`
})

const message = ref('')
const problem = ref('')
const save = useMutation({
  mutationFn: () => {
    const f = form.value
    return fees.saveFineRule({
      type: f.type, includeLate: f.includeLate,
      ...(f.type !== 'none' ? { amount: String(f.amount), graceDays: grace.value } : {}),
      ...(f.type === 'per_day' ? { max: String(f.max) } : {}),
    })
  },
  onSuccess: async (r) => {
    problem.value = ''
    await queryClient.invalidateQueries({ queryKey: ['fees'] })
    message.value = r.bills ? `Saved. ${plural(r.bills, 'bill')} already sent changed too.` : 'Saved.'
  },
  onError: (e) => { message.value = ''; problem.value = problemText(e) },
})
</script>

<template>
  <!-- Not shown until the server knows about fines. -->
  <section v-if="saved.isSuccess.value" class="ui-card" aria-labelledby="late-fine">
    <div class="ui-card-head"><h2 id="late-fine">Late fine</h2></div>
    <form class="ui-form" @submit.prevent="save.mutate()" @input="message = ''">
      <label class="ui-field wide">When a fee is paid late
        <select v-model="form.type">
          <option value="none">No fine</option>
          <option value="fixed">One fixed fine</option>
          <option value="per_day">A fine for each day</option>
        </select>
      </label>
      <template v-if="form.type !== 'none'">
        <label class="ui-field">{{ form.type === 'fixed' ? 'Fine (₹)' : 'Fine per day (₹)' }}<input v-model="form.amount" inputmode="decimal" required /></label>
        <label v-if="form.type === 'per_day'" class="ui-field">Never more than (₹)<input v-model="form.max" inputmode="decimal" required /></label>
        <label class="ui-field">Extra days allowed<input v-model.number="form.graceDays" type="number" min="0" max="90" /></label>
      </template>
      <p v-if="example" class="ui-note">{{ example }}</p>
      <p class="ui-note">This applies to new bills and to bills not late yet. The fine stops on the day the fee is paid.</p>
      <label class="ui-check wide"><input v-model="form.includeLate" type="checkbox" /> Also change bills that are already late</label>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <p v-if="message" class="ui-done" role="status">{{ message }}</p>
      <div class="ui-actions"><button class="ui-btn" :disabled="!ok || save.isPending.value">Save fine</button></div>
    </form>
  </section>
</template>
