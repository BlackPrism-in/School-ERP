<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Printer } from 'lucide-vue-next'
import { family } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { openCheckout } from '../../lib/checkout'
import { paidBy } from '../../lib/fees'
import { fullDay, problemText, rupees } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { ChildBill, PaymentState } from '../../api/types'

const props = defineProps<{ studentId: string; childName: string; school: string }>()
const queryClient = useQueryClient()
const fees = useQuery({ queryKey: computed(() => ['family', props.studentId, 'fees']), queryFn: () => family.fees(props.studentId) })

const titleOf = (b: ChildBill) => b.title ?? `Bill ${b.invoiceNo}`
const bills = computed(() => [...(fees.data.value?.dueNow ?? []), ...(fees.data.value?.upcoming ?? [])])
const canPay = computed(() => Boolean(fees.data.value?.onlinePayment))
const feeEach = computed(() => fees.data.value?.convenienceFee ?? 0)

// What is due is ticked to begin with; the rest can be paid early.
const chosen = ref<string[]>([])
watch(() => fees.data.value, (d) => { chosen.value = (d?.dueNow ?? []).map((b) => b.invoiceId) }, { immediate: true })
const sum = computed(() =>
  bills.value.filter((b) => chosen.value.includes(b.invoiceId)).reduce((paise, b) => paise + Math.round(b.balance * 100), 0) / 100,
)

const result = ref<PaymentState | null>(null)
const closed = ref(false)
const problem = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

async function settle(state: PaymentState, triesLeft = 10) {
  result.value = state
  if (state.status === 'paid') {
    closed.value = false
    await queryClient.invalidateQueries({ queryKey: ['family', props.studentId] })
  } else if (state.status === 'pending' && triesLeft > 0) {
    // The bank can take a few seconds to tell Razorpay.
    timer = setTimeout(() => {
      family.payment(state.id).then((next) => settle(next, triesLeft - 1)).catch(() => settle(state, triesLeft - 1))
    }, 3000)
  }
}

const pay = useMutation({
  mutationFn: async () => {
    clearTimeout(timer)
    result.value = null
    closed.value = false
    problem.value = ''
    const order = await family.pay(props.studentId, chosen.value)
    const answer = await openCheckout(order, props.school, `School fees for ${props.childName}`)
    if (answer) return settle(await family.confirmPayment(order.id, answer))
    // Closed the window. A UPI payment may have gone through all the same.
    const state = await family.payment(order.id)
    closed.value = state.status !== 'paid'
    return settle(state, 0)
  },
  onError: async (e) => {
    problem.value = e instanceof ApiError ? problemText(e) : 'The payment window could not open. Check your connection and try again.'
    if (e instanceof ApiError && e.code === 'fees_changed') await fees.refetch()
  },
})
const checkAgain = useMutation({
  mutationFn: () => family.payment(result.value!.id),
  onSuccess: (s) => settle(s, 0),
  onError: (e) => (problem.value = problemText(e)),
})
</script>

<template>
  <LoadingPanel v-if="fees.isPending.value" :rows="3" label="Loading fees…" />
  <ErrorPanel v-else-if="fees.isError.value" :error="fees.error.value" @retry="fees.refetch()" />
  <div v-else-if="fees.data.value" class="ui-stack">
    <p v-if="result?.status === 'paid'" class="ui-done" role="status">
      {{ rupees(result.amount) }} paid. Receipt {{ result.receiptNo }}.
    </p>
    <section class="ui-card" aria-labelledby="to-pay">
      <div class="ui-card-head"><h2 id="to-pay">Fees to pay</h2></div>
      <p v-if="!bills.length" class="ui-note">Nothing to pay. Thank you.</p>
      <form v-else @submit.prevent="pay.mutate()">
        <ul class="ui-rows">
          <li v-for="b in bills" :key="b.invoiceId">
            <div>
              <component :is="canPay ? 'label' : 'div'" class="ui-check">
                <input v-if="canPay" v-model="chosen" type="checkbox" :value="b.invoiceId" :disabled="pay.isPending.value" />
                <span><strong>{{ titleOf(b) }}</strong><small>{{ b.late ? 'Was due' : 'Due' }} {{ fullDay(b.dueDate) }}<template v-if="b.fine">, includes {{ rupees(b.fine) }} late fine</template></small></span>
              </component>
            </div>
            <strong>{{ rupees(b.balance) }}</strong>
          </li>
        </ul>
        <template v-if="canPay">
          <p v-if="fees.data.value.testMode" class="ui-note">Test mode: no real money is taken.</p>
          <p v-if="feeEach > 0" class="ui-note">A convenience fee of {{ rupees(feeEach) }} is added for paying online.</p>
          <div class="ui-actions">
            <button class="ui-btn" :disabled="!sum || pay.isPending.value">{{ pay.isPending.value ? 'Waiting for the payment…' : sum ? `Pay ${rupees(sum + feeEach)}` : 'Choose a fee to pay' }}</button>
          </div>
        </template>
        <p v-else class="ui-note">Please pay at the school office.</p>
      </form>
      <p v-if="result?.status === 'pending' && !closed" class="ui-note" role="status">Waiting for the bank to confirm. You can leave this page; the receipt will show here once it does.</p>
      <p v-if="closed || result?.status === 'failed'" class="ui-problem" role="alert">
        {{ result?.message ?? 'The payment was not finished.' }} If money left your account, check again in a few minutes.
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="checkAgain.isPending.value" @click="checkAgain.mutate()">Check again</button>
      </p>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
    </section>

    <section v-if="fees.data.value.receipts.length" class="ui-card" aria-labelledby="receipts">
      <div class="ui-card-head"><h2 id="receipts">Receipts</h2></div>
      <ul class="ui-rows">
        <li v-for="r in fees.data.value.receipts" :key="r.receiptNo">
          <div><strong>{{ r.receiptNo }}</strong><small>{{ fullDay(r.paidOn) }}, {{ r.method === 'online' ? 'paid online' : paidBy(r.method) }}</small></div>
          <span class="paid">
            <strong>{{ rupees(r.amount) }}</strong>
            <RouterLink v-if="r.id" class="ui-btn ui-btn--quiet ui-btn--small" :to="{ name: 'family-receipt', params: { studentId, paymentId: r.id } }" :aria-label="`Receipt ${r.receiptNo}, to print`"><Printer :size="15" /> Receipt</RouterLink>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.paid { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px 12px; }
</style>
