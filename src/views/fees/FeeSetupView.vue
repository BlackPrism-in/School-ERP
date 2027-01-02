<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Plus, Upload } from 'lucide-vue-next'
import { fees, school } from '../../api/endpoints'
import { addMonths, effectText, isAmount, monthsApart, paise } from '../../lib/fees'
import { fullDay, plural, problemText, rupees } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ConcessionCard from '../../components/ConcessionCard.vue'
import FineRuleCard from '../../components/FineRuleCard.vue'
import TakeBackDialog from '../../components/TakeBackDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { BillEffect, FeePlan } from '../../api/types'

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

type Payment = { name: string; dueDate: string; amounts: Record<string, string> }
const MAX_PAYMENTS = 12
const adding = ref(false)
const plan = ref({ name: '', classLevelId: '' })
const payments = ref<Payment[]>([])
const planError = ref('')
// Offered once the server knows about fines and instalments.
const inParts = useQuery({ queryKey: ['fees', 'fine-rule'], queryFn: fees.fineRule })
// The plan being corrected, or none for a new one.
const editing = ref<FeePlan | null>(null)
const sent = computed(() => Boolean(editing.value?.assignedCount))
/** What saving would do to bills already sent. Shown first, then saved. */
const effect = ref<BillEffect | null>(null)

const blank = (n: number): Payment => ({ name: `Payment ${n}`, dueDate: '', amounts: {} })
const itemsOf = (p: Payment) =>
  Object.entries(p.amounts)
    .map(([feeHeadId, amount]) => ({ feeHeadId, amount: String(amount).trim() }))
    .filter((i) => i.amount !== '' && Number(i.amount) !== 0)
const inOrder = computed(() => payments.value.every((p, n) => !n || !p.dueDate || p.dueDate > payments.value[n - 1]!.dueDate))
const planOk = computed(() =>
  Boolean(plan.value.name.trim()) && inOrder.value &&
  payments.value.every((p) => p.name.trim() && p.dueDate && itemsOf(p).length > 0 && itemsOf(p).every((i) => isAmount(i.amount))))
const yearTotal = computed(() => payments.value.reduce((n, p) => n + itemsOf(p).reduce((m, i) => m + (isAmount(i.amount) ? paise(i.amount) : 0), 0), 0) / 100)

function startPlan(p?: FeePlan) {
  editing.value = p ?? null
  plan.value = { name: p?.name ?? '', classLevelId: p?.classLevelId ?? '' }
  payments.value = p?.instalments?.length
    ? p.instalments.map((i) => ({ name: i.name, dueDate: i.dueDate, amounts: Object.fromEntries((i.items ?? []).map((x) => [x.feeHeadId, String(Number(x.amount))])) }))
    : [blank(1)]
  planError.value = ''
  effect.value = null
  adding.value = true
}
const count = computed({
  get: () => payments.value.length,
  set: (n: number) => { payments.value = Array.from({ length: n }, (_, i) => payments.value[i] ?? blank(i + 1)) },
})
/** Most plans are the same amount every time: type it once. */
function fillRest() {
  const first = payments.value[0]!
  payments.value = payments.value.map((p, n) => n === 0 ? p : {
    ...p, amounts: { ...first.amounts }, dueDate: first.dueDate ? addMonths(first.dueDate, n * monthsApart(payments.value.length)) : p.dueDate,
  })
}
const planInput = () => ({
  name: plan.value.name.trim(),
  ...(payments.value.length === 1
    ? { dueDate: payments.value[0]!.dueDate, items: itemsOf(payments.value[0]!) }
    : { instalments: payments.value.map((p) => ({ name: p.name.trim(), dueDate: p.dueDate, items: itemsOf(p) })) }),
  ...(plan.value.classLevelId ? { classLevelId: plan.value.classLevelId } : {}),
})
const savePlan = useMutation({
  mutationFn: async () => {
    planError.value = ''
    if (!editing.value) { await fees.createStructure(planInput()); return null }
    const look = sent.value && !effect.value
    const result = await fees.changeStructure(editing.value.id, planInput(), look)
    return look ? result : null
  },
  onSuccess: async (look) => {
    effect.value = look
    if (!look) { adding.value = false; await refresh() }
  },
  onError: (e) => (planError.value = problemText(e)),
})

const takingBack = ref<FeePlan | null>(null)
const removing = ref<FeePlan | null>(null)
const removeError = ref('')
const removePlan = useMutation({
  mutationFn: () => fees.removeStructure(removing.value!.id),
  onSuccess: async () => { removing.value = null; await refresh() },
  onError: (e) => (removeError.value = problemText(e)),
})
// Offered once the server can do it.
const concessions = useQuery({ queryKey: ['fees', 'concessions'], queryFn: fees.concessions })
const canChange = computed(() => concessions.isSuccess.value)
const oldDues = useQuery({ queryKey: ['fees', 'old-dues'], queryFn: fees.oldDues })
const canImport = computed(() => oldDues.isSuccess.value)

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
    <RouterLink v-if="canImport" class="ui-btn ui-btn--quiet" to="/app/fees/import"><Upload :size="16" /> Import old dues</RouterLink>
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

    <FineRuleCard />

    <ConcessionCard />

    <section class="ui-card" aria-labelledby="plans">
      <div class="ui-card-head">
        <h2 id="plans">Fee plans this year</h2>
        <div class="head-buttons">
          <RouterLink v-if="canImport" class="ui-btn ui-btn--quiet ui-btn--small" to="/app/fees/import?list=plans"><Upload :size="16" /> Import from Excel</RouterLink>
          <button type="button" class="ui-btn ui-btn--small" :disabled="!heads.data.value?.data.length" @click="startPlan()"><Plus :size="16" /> New plan</button>
        </div>
      </div>
      <LoadingPanel v-if="plans.isPending.value" :rows="3" />
      <ErrorPanel v-else-if="plans.isError.value" :error="plans.error.value" @retry="plans.refetch()" />
      <p v-else-if="!plans.data.value?.data.length" class="ui-note">No plans yet. A plan says which fees, for which class, and when they are due: all at once, or in up to twelve payments.</p>
      <ul v-else class="ui-rows">
        <li v-for="p in plans.data.value.data" :key="p.id">
          <div>
            <strong>{{ p.name }}, {{ rupees(p.totalAmount) }}</strong>
            <small>{{ p.className ?? 'Any class' }}<template v-if="p.dueDate && (p.instalments?.length ?? 1) < 2">, due {{ fullDay(p.dueDate) }}</template>. {{ p.items.map((i) => `${i.name} ${rupees(i.amount)}`).join(', ') }}</small>
            <small v-if="(p.instalments?.length ?? 0) > 1" class="parts">{{ p.instalments!.length }} payments: {{ p.instalments!.map((i) => `${i.name} ${rupees(i.amount)} by ${fullDay(i.dueDate)}`).join('; ') }}</small>
          </div>
          <span class="ui-chip" :class="{ 'ui-chip--good': p.assignedCount }">{{ p.assignedCount ? `${plural(p.assignedCount, 'student')} billed` : 'Nobody billed' }}</span>
          <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Bill a class for ${p.name}`" @click="startBill(p)">Bill a class</button>
          <template v-if="canChange">
            <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Change ${p.name}`" @click="startPlan(p)">Change</button>
            <button v-if="p.assignedCount" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Take back bills for ${p.name}`" @click="takingBack = p">Take back</button>
            <button v-else type="button" class="ui-btn ui-btn--danger ui-btn--small" :aria-label="`Remove ${p.name}`" @click="removing = p; removeError = ''">Remove</button>
          </template>
        </li>
      </ul>
    </section>
  </div>

  <AppDialog v-if="adding" :title="editing ? 'Change fee plan' : 'New fee plan'" @close="adding = false">
    <form class="ui-form" @submit.prevent="savePlan.mutate()" @input="effect = null">
      <p v-if="sent" class="ui-note">{{ plural(editing!.assignedCount, 'student') }} already billed. Bills with nothing paid on them follow this plan. To change the class or the number of payments, take the bills back first.</p>
      <label class="ui-field wide">Plan name<input v-model="plan.name" required maxlength="120" placeholder="Term 1 fees" /></label>
      <label class="ui-field">For class
        <select v-model="plan.classLevelId" :disabled="sent">
          <option value="">Any class</option>
          <option v-for="c in classes.data.value?.data ?? []" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </label>
      <label v-if="inParts.isSuccess.value" class="ui-field">Paid in
        <select v-model.number="count" :disabled="sent">
          <option v-for="n in MAX_PAYMENTS" :key="n" :value="n">{{ n === 1 ? 'One payment' : `${n} payments` }}</option>
        </select>
      </label>
      <component :is="count > 1 ? 'fieldset' : 'div'" v-for="(p, n) in payments" :key="n" class="wide" :class="{ part: count > 1 }">
        <legend v-if="count > 1">{{ p.name || `Payment ${n + 1}` }}</legend>
        <div class="ui-form">
          <label v-if="count > 1" class="ui-field">Name<input v-model="p.name" required maxlength="60" placeholder="Term 1" /></label>
          <label class="ui-field">Due date<input v-model="p.dueDate" type="date" required /></label>
          <label v-for="h in heads.data.value?.data ?? []" :key="h.id" class="ui-field">{{ h.name }} (₹)
            <input v-model="p.amounts[h.id]" inputmode="decimal" placeholder="0" />
          </label>
        </div>
        <button v-if="count > 1 && n === 0" type="button" class="ui-btn ui-btn--quiet ui-btn--small fill" :disabled="!p.dueDate && !itemsOf(p).length" @click="fillRest(); effect = null">
          Fill the other payments from this one
        </button>
      </component>
      <p v-if="count > 1 && yearTotal" class="ui-note"><strong>{{ rupees(yearTotal) }}</strong> in all, over {{ count }} payments.</p>
      <p v-if="!inOrder" class="ui-problem" role="alert">Each payment must be due after the one before it.</p>
      <p class="ui-note">Leave out any fee that is not in this plan.</p>
      <p v-if="effect" class="ui-done" role="status">{{ effectText(effect) }} Parents are not alerted about the change.</p>
      <p v-if="planError" class="ui-problem" role="alert">{{ planError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="adding = false">Cancel</button>
        <button class="ui-btn" :disabled="!planOk || savePlan.isPending.value">{{ !sent ? 'Save plan' : effect ? 'Save the change' : 'See what changes' }}</button>
      </div>
    </form>
  </AppDialog>

  <TakeBackDialog v-if="takingBack" :plans="[takingBack]" @close="takingBack = null" />

  <AppDialog v-if="removing" :title="`Remove ${removing.name}?`" @close="removing = null">
    <p class="ui-note">Nobody is billed for it. The plan goes; the change history keeps what it said.</p>
    <p v-if="removeError" class="ui-problem" role="alert">{{ removeError }}</p>
    <div class="ui-actions">
      <button type="button" class="ui-btn ui-btn--quiet" @click="removing = null">Keep it</button>
      <button type="button" class="ui-btn ui-btn--danger" :disabled="removePlan.isPending.value" @click="removePlan.mutate()">Remove plan</button>
    </div>
  </AppDialog>

  <AppDialog v-if="billing" :title="`Bill a class for ${billing.name}`" @close="billing = null">
    <form class="ui-form" @submit.prevent="bill.mutate()">
      <p class="ui-note">Each student gets {{ (billing.instalments?.length ?? 1) > 1 ? `${billing.instalments!.length} bills, ${rupees(billing.totalAmount)} in all` : `a bill of ${rupees(billing.totalAmount)}` }}. Anyone already billed for this plan is left out.</p>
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
.head-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
.inline { display: flex; gap: 10px; align-items: end; }
.inline .ui-field { flex: 1; }
.parts { display: block; margin-top: 3px; }
.part { min-width: 0; margin: 0; padding: 14px 16px 16px; border: 1px solid var(--line); border-radius: 16px; }
.part legend { padding: 0 6px; font-weight: 700; color: var(--ink); }
.fill { margin-top: 14px; }
</style>
