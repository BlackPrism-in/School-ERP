<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { fees } from '../api/endpoints'
import { can } from '../session'
import { fullDay, plural, problemText, rupees } from '../lib/format'
import type { OnlineFee } from '../api/types'

/** What parents paid in the app or on the website, and anything that needs a person. */
const queryClient = useQueryClient()
const list = useQuery({ queryKey: ['fees', 'online'], queryFn: fees.online })
const settings = useQuery({ queryKey: ['fees', 'online', 'settings'], queryFn: fees.onlineSettings })

const rows = computed(() => list.data.value?.data ?? [])
// An order the parent never paid is noise, unless something went wrong with it.
const shown = computed(() => rows.value.filter((r) => r.status === 'paid' || r.needsAttention || r.lastError))
const unpaid = computed(() => rows.value.filter((r) => !shown.value.includes(r)))
const showUnpaid = ref(false)

const message = ref('')
const problem = ref('')
const check = useMutation({
  mutationFn: (id: string) => fees.checkOnline(id),
  onSuccess: async (r) => {
    problem.value = ''
    message.value = r.status === 'paid' ? 'The payment arrived. The receipt is ready.' : 'Razorpay has no payment for this one.'
    await queryClient.invalidateQueries({ queryKey: ['fees'] })
  },
  onError: (e) => { message.value = ''; problem.value = problemText(e) },
})
const remind = useMutation({
  mutationFn: fees.remind,
  onSuccess: (r) => {
    problem.value = ''
    if (!r.students) message.value = 'No fee is due this week or overdue.'
    else if (!r.alerted) message.value = `${plural(r.students, 'student')} with fees due. Their families have no phone alerts on, or were already reminded today.`
    else message.value = `Reminder sent to ${plural(r.alerted, 'phone account')} for ${plural(r.students, 'student')} with fees due.`
  },
  onError: (e) => { message.value = ''; problem.value = problemText(e) },
})

function note(r: OnlineFee): string {
  if (r.needsAttention && Number(r.unallocatedAmount) > 0) {
    return `${rupees(r.unallocatedAmount)} was more than the fee owed. Refund it in Razorpay, then reverse the receipt.`
  }
  return r.lastError ?? ''
}
</script>

<template>
  <section class="ui-card" aria-labelledby="online">
    <div class="ui-card-head">
      <h2 id="online">Paid online</h2>
      <button v-if="can('fee.collect')" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="remind.isPending.value" @click="remind.mutate()">
        Remind families with fees due
      </button>
    </div>
    <p v-if="settings.data.value && !settings.data.value.working" class="ui-note">Online payment is off, so parents are asked to pay at the office.</p>
    <p v-else-if="settings.data.value?.mode === 'test'" class="ui-note">Razorpay is in test mode. No real money moves.</p>
    <p v-if="message" class="ui-done" role="status">{{ message }}</p>
    <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>

    <p v-if="list.isSuccess.value && !shown.length" class="ui-note">No online payments yet.</p>
    <ul v-else class="ui-rows">
      <li v-for="r in [...shown, ...(showUnpaid ? unpaid : [])]" :key="r.id">
        <div>
          <strong>{{ r.studentName }}, {{ rupees(r.amount) }}</strong>
          <small>
            {{ r.admissionNo }}, {{ fullDay(r.paidAt ?? r.createdAt) }}<template v-if="r.receiptNo">, receipt {{ r.receiptNo }}</template>
          </small>
          <small v-if="note(r)" class="why">{{ note(r) }}</small>
        </div>
        <span v-if="r.needsAttention" class="ui-chip ui-chip--bad">Needs attention</span>
        <span v-else-if="r.receiptStatus === 'reversed'" class="ui-chip">Reversed</span>
        <span v-else-if="r.status === 'paid'" class="ui-chip ui-chip--good">Paid</span>
        <span v-else class="ui-chip ui-chip--warn">Not paid</span>
        <button v-if="r.status !== 'paid' && can('fee.collect')" type="button" class="ui-btn ui-btn--quiet ui-btn--small"
          :aria-label="`Check payment for ${r.studentName}`" :disabled="check.isPending.value" @click="check.mutate(r.id)">Check</button>
      </li>
    </ul>
    <button v-if="unpaid.length" type="button" class="ui-btn ui-btn--quiet ui-btn--small more" @click="showUnpaid = !showUnpaid">
      {{ showUnpaid ? 'Hide unfinished' : `Show ${unpaid.length} started but not paid` }}
    </button>
  </section>
</template>

<style scoped>
.why { display: block; margin-top: 3px; color: #9f1239 !important; }
.more { margin-top: 12px; }
</style>
