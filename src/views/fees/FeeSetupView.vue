<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Plus } from 'lucide-vue-next'
import { fees, school } from '../../api/endpoints'
import { fullDay, plural, problemText, rupees } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { FeePlan } from '../../api/types'

const queryClient = useQueryClient()
const refresh = () => queryClient.invalidateQueries({ queryKey: ['fees'] })

const heads = useQuery({ queryKey: ['fees', 'heads'], queryFn: fees.heads })
const plans = useQuery({ queryKey: ['fees', 'plans'], queryFn: fees.structures })
const classes = useQuery({ queryKey: ['school', 'classes'], queryFn: school.classes })
const sections = useQuery({ queryKey: ['school', 'sections'], queryFn: () => school.sections() })

// ------------------------------------------------------------- fee types

const newHead = ref('')
const headError = ref('')
const addHead = useMutation({
  mutationFn: () => fees.createHead({ name: newHead.value.trim() }),
  onSuccess: async () => { newHead.value = ''; headError.value = ''; await refresh() },
  onError: (e) => (headError.value = problemText(e)),
})

// ------------------------------------------------------------- fee plans

const adding = ref(false)
const plan = ref({ name: '', classLevelId: '', dueDate: '' })
const amounts = ref<Record<string, string>>({})
const planError = ref('')
const items = computed(() =>
  Object.entries(amounts.value)
    .map(([feeHeadId, amount]) => ({ feeHeadId, amount: String(amount).trim() }))
    .filter((i) => i.amount !== '' && Number(i.amount) !== 0),
)
const amountsOk = computed(() => items.value.length > 0 && items.value.every((i) => /^\d+(\.\d{1,2})?$/.test(i.amount)))
function startPlan() {
  plan.value = { name: '', classLevelId: '', dueDate: '' }
  amounts.value = {}
  planError.value = ''
  adding.value = true
}
const addPlan = useMutation({
  mutationFn: () => fees.createStructure({
    name: plan.value.name.trim(), dueDate: plan.value.dueDate, items: items.value,
    ...(plan.value.classLevelId ? { classLevelId: plan.value.classLevelId } : {}),
  }),
  onSuccess: async () => { adding.value = false; await refresh() },
  onError: (e) => (planError.value = problemText(e)),
})

// ---------------------------------------------------------- bill a class

const billing = ref<FeePlan | null>(null)
const billSection = ref('')
const billResult = ref('')
const billError = ref('')
const billable = computed(() =>
  (sections.data.value?.data ?? []).filter((s) => s.studentCount > 0 && (!billing.value?.classLevelId || s.classId === billing.value.classLevelId)),
)
function startBill(p: FeePlan) {
  billing.value = p
  billSection.value = ''
  billResult.value = ''
  billError.value = ''
}
watch(billSection, () => { billResult.value = ''; billError.value = '' })
const bill = useMutation({
  mutationFn: () => fees.assign({ sectionId: billSection.value, feeStructureId: billing.value!.id }),
  onSuccess: async (r) => {
    billError.value = ''
    billResult.value = r.created
      ? `${plural(r.created, 'student')} billed.${r.skipped ? ` ${r.skipped} already had this bill.` : ''}`
      : 'Everyone in this class already has this bill.'
    await refresh()
  },
  onError: (e) => (billError.value = problemText(e)),
})

// -------------------------------------------------------- online payment

const settings = useQuery({ queryKey: ['fees', 'online', 'settings'], queryFn: fees.onlineSettings })
const online = ref({ enabled: false, linkedAccountId: '', convenienceFee: '0' })
const onlineError = ref('')
const onlineSaved = ref(false)
watch(() => settings.data.value, (s) => {
  if (s) online.value = { enabled: s.enabled, linkedAccountId: s.linkedAccountId ?? '', convenienceFee: String(Number(s.convenienceFee)) }
}, { immediate: true })
const saveOnline = useMutation({
  mutationFn: () => fees.saveOnlineSettings({
    enabled: online.value.enabled,
    linkedAccountId: online.value.linkedAccountId.trim() || null,
    convenienceFee: String(online.value.convenienceFee || '0'),
  }),
  onSuccess: async () => { onlineError.value = ''; onlineSaved.value = true; await refresh() },
  onError: (e) => { onlineSaved.value = false; onlineError.value = problemText(e) },
})
const onlineState = computed(() => {
  const s = settings.data.value
  if (!s) return ''
  if (s.mode === 'off') return 'Razorpay is not connected to the server yet.'
  if (!s.working) return s.mode === 'live' && s.enabled ? 'Switched on, but the school’s Razorpay account is missing.' : 'Parents pay at the office.'
  return s.mode === 'test' ? 'On, in test mode. No real money moves.' : 'On. Parents can pay from their phone.'
})
</script>

<template>
  <RouterLink to="/app/fees" class="ui-back"><ArrowLeft :size="16" /> Fees</RouterLink>
  <div class="ui-head">
    <div>
      <h1>Fee setup</h1>
      <p>Name the fees you charge, make a plan for each class, then bill the class.</p>
    </div>
  </div>

  <div class="ui-stack">
    <div class="ui-split">
      <section class="ui-card" aria-labelledby="types">
        <div class="ui-card-head"><h2 id="types">Fee types</h2></div>
        <LoadingPanel v-if="heads.isPending.value" :rows="2" />
        <ErrorPanel v-else-if="heads.isError.value" :error="heads.error.value" @retry="heads.refetch()" />
        <template v-else>
          <p v-if="!heads.data.value?.data.length" class="ui-note">None yet. Most schools start with tuition, admission and exam fees.</p>
          <p v-else class="chips"><span v-for="h in heads.data.value.data" :key="h.id" class="ui-chip">{{ h.name }}</span></p>
        </template>
        <form class="inline" @submit.prevent="addHead.mutate()">
          <label class="ui-field">New fee type<input v-model="newHead" maxlength="80" placeholder="Tuition fee" required /></label>
          <button class="ui-btn" :disabled="!newHead.trim() || addHead.isPending.value"><Plus :size="16" /> Add</button>
        </form>
        <p v-if="headError" class="ui-problem" role="alert">{{ headError }}</p>
      </section>

      <section class="ui-card" aria-labelledby="online-setup">
        <div class="ui-card-head"><h2 id="online-setup">Online payment</h2></div>
        <p class="ui-note">{{ onlineState }}</p>
        <form v-if="settings.data.value?.canEdit" class="ui-form" @submit.prevent="saveOnline.mutate()" @input="onlineSaved = false">
          <label class="ui-check wide"><input v-model="online.enabled" type="checkbox" /> Let parents pay online</label>
          <label class="ui-field">School’s Razorpay account
            <input v-model="online.linkedAccountId" placeholder="acc_…" maxlength="40" autocomplete="off" />
          </label>
          <label class="ui-field">Convenience fee (₹)
            <input v-model="online.convenienceFee" type="number" min="0" max="500" step="0.01" />
          </label>
          <p class="ui-note">The convenience fee is added to each payment and stays with BlackPrism. The school receives the full fee. At ₹0, Razorpay’s charges come out of BlackPrism’s account.</p>
          <p v-if="onlineError" class="ui-problem" role="alert">{{ onlineError }}</p>
          <p v-if="onlineSaved" class="ui-done" role="status">Saved.</p>
          <div class="ui-actions"><button class="ui-btn" :disabled="saveOnline.isPending.value">Save</button></div>
        </form>
        <p v-else-if="settings.data.value" class="ui-note">BlackPrism sets this up with your school’s bank details.</p>
      </section>
    </div>

    <section class="ui-card" aria-labelledby="plans">
      <div class="ui-card-head">
        <h2 id="plans">Fee plans this year</h2>
        <button type="button" class="ui-btn ui-btn--small" :disabled="!heads.data.value?.data.length" @click="startPlan"><Plus :size="16" /> New plan</button>
      </div>
      <LoadingPanel v-if="plans.isPending.value" :rows="3" />
      <ErrorPanel v-else-if="plans.isError.value" :error="plans.error.value" @retry="plans.refetch()" />
      <p v-else-if="!plans.data.value?.data.length" class="ui-note">No plans yet. A plan is one bill: the fees in it, the class it is for, and when it is due.</p>
      <ul v-else class="ui-rows">
        <li v-for="p in plans.data.value.data" :key="p.id">
          <div>
            <strong>{{ p.name }}, {{ rupees(p.totalAmount) }}</strong>
            <small>{{ p.className ?? 'Any class' }}<template v-if="p.dueDate">, due {{ fullDay(p.dueDate) }}</template>. {{ p.items.map((i) => `${i.name} ${rupees(i.amount)}`).join(', ') }}</small>
          </div>
          <span class="ui-chip" :class="{ 'ui-chip--good': p.assignedCount }">{{ p.assignedCount ? `${plural(p.assignedCount, 'student')} billed` : 'Nobody billed' }}</span>
          <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Bill a class for ${p.name}`" @click="startBill(p)">Bill a class</button>
        </li>
      </ul>
    </section>
  </div>

  <AppDialog v-if="adding" title="New fee plan" @close="adding = false">
    <form class="ui-form" @submit.prevent="addPlan.mutate()">
      <label class="ui-field wide">Plan name<input v-model="plan.name" required maxlength="120" placeholder="Term 1 fees" /></label>
      <label class="ui-field">For class
        <select v-model="plan.classLevelId">
          <option value="">Any class</option>
          <option v-for="c in classes.data.value?.data ?? []" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </label>
      <label class="ui-field">Due date<input v-model="plan.dueDate" type="date" required /></label>
      <label v-for="h in heads.data.value?.data ?? []" :key="h.id" class="ui-field">{{ h.name }} (₹)
        <input v-model="amounts[h.id]" inputmode="decimal" placeholder="0" />
      </label>
      <p class="ui-note">Leave out any fee that is not in this plan. A plan cannot be changed after it is saved.</p>
      <p v-if="planError" class="ui-problem" role="alert">{{ planError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="adding = false">Cancel</button>
        <button class="ui-btn" :disabled="!plan.name.trim() || !plan.dueDate || !amountsOk || addPlan.isPending.value">Save plan</button>
      </div>
    </form>
  </AppDialog>

  <AppDialog v-if="billing" :title="`Bill a class for ${billing.name}`" @close="billing = null">
    <form class="ui-form" @submit.prevent="bill.mutate()">
      <p class="ui-note">Each student gets a bill of {{ rupees(billing.totalAmount) }}. Anyone already billed for this plan is left out.</p>
      <label class="ui-field wide">Class
        <select v-model="billSection" required>
          <option value="" disabled>Choose…</option>
          <option v-for="s in billable" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }} ({{ plural(s.studentCount, 'student') }})</option>
        </select>
        <small v-if="sections.isSuccess.value && !billable.length">No class with students for this plan.</small>
      </label>
      <p v-if="billError" class="ui-problem" role="alert">{{ billError }}</p>
      <p v-if="billResult" class="ui-done" role="status">{{ billResult }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="billing = null">{{ billResult ? 'Done' : 'Cancel' }}</button>
        <button class="ui-btn" :disabled="!billSection || !!billResult || bill.isPending.value">Send bills</button>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
.inline { display: flex; gap: 10px; align-items: end; }
.inline .ui-field { flex: 1; }
</style>
