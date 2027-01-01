<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { leave } from '../api/endpoints'
import { can } from '../session'
import { dayRange, problemText } from '../lib/format'
import AppDialog from '../components/AppDialog.vue'
import ErrorPanel from '../components/ErrorPanel.vue'
import LoadingPanel from '../components/LoadingPanel.vue'
import type { Leave, LeaveStatus, StaffLeave } from '../api/types'

const router = useRouter()
const queryClient = useQueryClient()
const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ['leave'] }), queryClient.invalidateQueries({ queryKey: ['timetable'] })])
const LABEL: Record<LeaveStatus, string> = { pending: 'Waiting', approved: 'Approved', rejected: 'Not approved', cancelled: 'Cancelled' }
const TONE: Record<LeaveStatus, string> = { pending: 'ui-chip--warn', approved: 'ui-chip--good', rejected: 'ui-chip--bad', cancelled: '' }

// ------------------------------------------------------------------ mine

const mine = useQuery({ queryKey: ['leave', 'mine'], queryFn: leave.mine })
const form = ref({ fromDate: '', toDate: '', reason: '' })
const askError = ref('')
const asked = ref(false)
const ask = useMutation({
  mutationFn: () => leave.ask({ ...form.value, toDate: form.value.toDate || form.value.fromDate, reason: form.value.reason.trim() }),
  onSuccess: async () => {
    form.value = { fromDate: '', toDate: '', reason: '' }
    askError.value = ''
    asked.value = true
    await refresh()
  },
  onError: (e) => { asked.value = false; askError.value = problemText(e) },
})
const cancelError = ref('')
const cancel = useMutation({
  mutationFn: (id: string) => leave.cancel(id),
  onSuccess: async () => { cancelError.value = ''; asked.value = false; await refresh() },
  onError: (e) => (cancelError.value = problemText(e)),
})
const canCancel = (l: Leave) => l.status === 'pending' || (l.status === 'approved' && l.fromDate > (mine.data.value?.today ?? ''))

// ---------------------------------------------------------------- office

const office = computed(() => can('staff.write'))
const all = useQuery({ queryKey: ['leave', 'all'], queryFn: leave.all, enabled: office })
const waiting = computed(() => (all.data.value?.data ?? []).filter((l) => l.status === 'pending'))
const settled = computed(() => (all.data.value?.data ?? []).filter((l) => l.status !== 'pending'))

const deciding = ref<{ request: StaffLeave; approve: boolean } | null>(null)
const note = ref('')
const decideError = ref('')
function openDecision(request: StaffLeave, approve: boolean) {
  note.value = ''
  decideError.value = ''
  deciding.value = { request, approve }
}
const approved = ref('')
const noteReady = computed(() => deciding.value?.approve || note.value.trim().length >= 3)
const decide = useMutation({
  mutationFn: () => leave.decide(deciding.value!.request.id, { approve: deciding.value!.approve, ...(note.value.trim() ? { note: note.value.trim() } : {}) }),
  onSuccess: async ({ coverFrom }) => {
    const { approve, request } = deciding.value!
    approved.value = approve ? `Approved for ${request.staffName}.${coverFrom === null ? ' No classes need cover.' : ''}` : ''
    deciding.value = null
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    await refresh()
    // Their classes need someone: straight on to choosing who.
    if (coverFrom && can('settings.manage')) await router.push({ path: '/app/timetable', query: { tab: 'cover', date: coverFrom } })
  },
  onError: (e) => (decideError.value = problemText(e)),
})
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Leave</h1>
      <p>{{ office ? 'Staff ask here, and you decide.' : 'Ask for leave and see the answer.' }}</p>
    </div>
  </div>

  <div class="ui-stack">
    <section v-if="office" class="ui-card" aria-labelledby="waiting">
      <div class="ui-card-head"><h2 id="waiting">Waiting for an answer</h2></div>
      <p v-if="approved" class="ui-done" role="status">{{ approved }}</p>
      <LoadingPanel v-if="all.isPending.value" :rows="2" />
      <ErrorPanel v-else-if="all.isError.value" :error="all.error.value" @retry="all.refetch()" />
      <p v-else-if="!waiting.length" class="ui-note">No requests are waiting.</p>
      <ul v-else class="ui-rows">
        <li v-for="l in waiting" :key="l.id">
          <div><strong>{{ l.staffName }}, {{ dayRange(l.fromDate, l.toDate) }}</strong><small>{{ l.reason }}</small></div>
          <button type="button" class="ui-btn ui-btn--small" :aria-label="`Approve leave for ${l.staffName}`" @click="openDecision(l, true)">Approve</button>
          <button type="button" class="ui-btn ui-btn--danger ui-btn--small" :aria-label="`Turn down leave for ${l.staffName}`" @click="openDecision(l, false)">Turn down</button>
        </li>
      </ul>
    </section>

    <div v-if="mine.data.value?.canAsk" class="ui-split">
      <section class="ui-card" aria-labelledby="ask">
        <div class="ui-card-head"><h2 id="ask">Ask for leave</h2></div>
        <form class="ui-form" @submit.prevent="ask.mutate()">
          <label class="ui-field">First day<input v-model="form.fromDate" type="date" required /></label>
          <label class="ui-field">Last day<input v-model="form.toDate" type="date" :min="form.fromDate" /><small>Leave empty for one day.</small></label>
          <label class="ui-field wide">Reason<input v-model="form.reason" required minlength="3" maxlength="500" /></label>
          <p v-if="askError" class="ui-problem" role="alert">{{ askError }}</p>
          <p v-if="asked" class="ui-done" role="status">Sent to the school office.</p>
          <div class="ui-actions"><button class="ui-btn" :disabled="!form.fromDate || form.reason.trim().length < 3 || ask.isPending.value">Send request</button></div>
        </form>
      </section>
      <section class="ui-card" aria-labelledby="mine">
        <div class="ui-card-head"><h2 id="mine">My requests</h2></div>
        <p v-if="!mine.data.value.data.length" class="ui-note">None this year.</p>
        <ul v-else class="ui-rows">
          <li v-for="l in mine.data.value.data" :key="l.id">
            <div><strong>{{ dayRange(l.fromDate, l.toDate) }}</strong><small>{{ l.reason }}<template v-if="l.decisionNote">. Office: {{ l.decisionNote }}</template></small></div>
            <span class="ui-chip" :class="TONE[l.status]">{{ LABEL[l.status] }}</span>
            <button v-if="canCancel(l)" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Cancel leave ${dayRange(l.fromDate, l.toDate)}`" :disabled="cancel.isPending.value" @click="cancel.mutate(l.id)">Cancel</button>
          </li>
        </ul>
        <p v-if="cancelError" class="ui-problem" role="alert">{{ cancelError }}</p>
      </section>
    </div>
    <p v-else-if="mine.isSuccess.value && !office" class="ui-card ui-note">Your login is not linked to a staff record. Ask the office to add you under Staff.</p>
    <ErrorPanel v-else-if="mine.isError.value" :error="mine.error.value" @retry="mine.refetch()" />

    <section v-if="office && settled.length" class="ui-card" aria-labelledby="settled">
      <div class="ui-card-head"><h2 id="settled">Earlier requests</h2></div>
      <ul class="ui-rows">
        <li v-for="l in settled" :key="l.id">
          <div><strong>{{ l.staffName }}, {{ dayRange(l.fromDate, l.toDate) }}</strong><small>{{ l.reason }}<template v-if="l.decisionNote">. Note: {{ l.decisionNote }}</template></small></div>
          <span class="ui-chip" :class="TONE[l.status]">{{ LABEL[l.status] }}</span>
        </li>
      </ul>
    </section>
  </div>

  <AppDialog v-if="deciding" :title="`${deciding.approve ? 'Approve' : 'Turn down'} leave for ${deciding.request.staffName}?`" @close="deciding = null">
    <form class="ui-form" @submit.prevent="decide.mutate()">
      <p class="ui-note">{{ dayRange(deciding.request.fromDate, deciding.request.toDate) }}. {{ deciding.request.reason }}</p>
      <label class="ui-field wide">{{ deciding.approve ? 'Note to them (optional)' : 'Why? They will see this.' }}<input v-model="note" :required="!deciding.approve" maxlength="300" /></label>
      <p v-if="decideError" class="ui-problem" role="alert">{{ decideError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="deciding = null">Cancel</button>
        <button class="ui-btn" :class="{ 'ui-btn--danger': !deciding.approve }" :disabled="!noteReady || decide.isPending.value">{{ deciding.approve ? 'Approve' : 'Turn down' }}</button>
      </div>
    </form>
  </AppDialog>
</template>
