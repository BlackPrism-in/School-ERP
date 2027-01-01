<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Bell, Download, Printer } from 'lucide-vue-next'
import { dashboard, fees } from '../../api/endpoints'
import { can } from '../../session'
import { saveCsv } from '../../lib/csv'
import { localPhone, paise, REMINDER } from '../../lib/fees'
import { fullDay, isoDay, plural, problemText, rupees } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { FeeDue } from '../../api/types'

/** Everyone who owes the school money: to print, to open in Excel, or to remind. */
const queryClient = useQueryClient()
const dues = useQuery({ queryKey: ['fees', 'outstanding'], queryFn: fees.outstanding })
// The menu has already asked for this; here it names the school on paper.
const school = useQuery({ queryKey: ['dashboard', 'summary'], queryFn: dashboard.summary, staleTime: 60_000 })
const all = computed(() => dues.data.value?.data ?? [])

const WHICH = { late: 'Late', soon: 'Late or due this week', all: 'Everyone who owes' } as const
const which = ref<keyof typeof WHICH>('late')
const classOf = (d: FeeDue) => `${d.className} ${d.sectionName ?? ''}`.trim()
const room = ref('')
const rooms = computed(() => [...new Set(all.value.map(classOf))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })))
const shown = computed(() =>
  all.value.filter((d) => (which.value === 'all' || d.overdue || (which.value === 'soon' && d.dueSoon)) && (!room.value || classOf(d) === room.value)),
)
const sum = (list: FeeDue[], of: (d: FeeDue) => string | undefined) => list.reduce((n, d) => n + paise(of(d) ?? 0), 0) / 100

// Everyone listed is ticked to begin with, except families not to be reminded.
const ticked = ref<string[]>([])
watch(shown, (list) => { ticked.value = list.filter((d) => d.reminders !== false).map((d) => d.studentId) }, { immediate: true })

const print = () => window.print()
function exportList() {
  saveCsv(`fees-due-${isoDay()}.csv`, [
    ['Student', 'Admission number', 'Class', 'Parent', 'Phone', 'Due', 'Days late', 'Late amount', 'Late fine in it', 'Total owed', 'Last reminder'],
    ...shown.value.map((d) => [
      d.name, d.admissionNo, classOf(d), d.contactName, d.contactPhone ? localPhone(d.contactPhone) : '', d.earliestDue, d.daysLate,
      d.lateAmount, d.fine, d.outstanding, d.remindedOn ? `${d.remindedOn} ${d.reminderResult ? REMINDER[d.reminderResult] : ''}`.trim() : '',
    ]),
  ])
}

// ---------------------------------------------------------------- remind

const asking = ref(false)
const problem = ref('')
const done = ref('')
const preview = useMutation({
  mutationFn: () => fees.remindPreview(ticked.value),
  onError: (e) => (problem.value = problemText(e)),
})
function ask() {
  problem.value = ''
  done.value = ''
  preview.reset()
  asking.value = true
  preview.mutate()
}
const send = useMutation({
  mutationFn: () => fees.remind(ticked.value),
  onSuccess: async (r) => {
    asking.value = false
    done.value = r.alerted ? `Reminder sent for ${plural(going.value, 'student')}. The last column shows which ones arrived.` : 'Nothing was sent.'
    await queryClient.invalidateQueries({ queryKey: ['fees', 'outstanding'] })
  },
  onError: (e) => (problem.value = problemText(e)),
})
const going = computed(() => (preview.data.value ? preview.data.value.ready.length + (preview.data.value.byWhatsApp?.length ?? 0) : 0))
const names = (list: string[]) => (list.length > 12 ? `${list.slice(0, 12).join(', ')} and ${list.length - 12} more` : list.join(', '))
</script>

<template>
  <div class="dues">
    <RouterLink to="/app/fees" class="ui-back"><ArrowLeft :size="16" /> Fees</RouterLink>
    <div class="ui-head">
      <div>
        <h1>Who hasn’t paid</h1>
        <p v-if="dues.isSuccess.value">
          {{ plural(shown.length, 'student') }}<template v-if="room"> in {{ room }}</template>,
          {{ rupees(sum(shown, (d) => d.outstanding)) }} owed, {{ rupees(sum(shown, (d) => d.lateAmount)) }} of it late.
          <span class="on-paper">{{ school.data.value?.school?.name }}, printed {{ fullDay(isoDay()) }}.</span>
        </p>
      </div>
      <div v-if="shown.length" class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="print"><Printer :size="16" /> Print</button>
        <button type="button" class="ui-btn ui-btn--quiet" @click="exportList"><Download :size="16" /> Open in Excel</button>
        <button v-if="can('fee.collect')" type="button" class="ui-btn" :disabled="!ticked.length" @click="ask"><Bell :size="16" /> Remind {{ plural(ticked.length, 'family', 'families') }}</button>
      </div>
    </div>

    <p v-if="done" class="ui-done after-head" role="status">{{ done }}</p>

    <section class="ui-card" aria-label="Students who owe fees">
      <div class="pick">
        <label class="ui-field">Show
          <select v-model="which"><option v-for="(label, key) in WHICH" :key="key" :value="key">{{ label }}</option></select>
        </label>
        <label class="ui-field">Class
          <select v-model="room"><option value="">All classes</option><option v-for="r in rooms" :key="r" :value="r">{{ r }}</option></select>
        </label>
      </div>
      <LoadingPanel v-if="dues.isPending.value" :rows="6" label="Loading who owes…" />
      <ErrorPanel v-else-if="dues.isError.value" :error="dues.error.value" @retry="dues.refetch()" />
      <p v-else-if="!shown.length" class="ui-note">{{ !all.length ? 'Nobody owes anything.' : which === 'late' ? 'Nobody is late here. Choose “Everyone who owes” to see bills still to come.' : 'Nobody here owes anything.' }}</p>
      <div v-else class="ui-scroll" tabindex="0" role="region" aria-label="List of students">
        <table class="ui-table">
          <thead>
            <tr>
              <th v-if="can('fee.collect')" class="tick"><span class="ui-sr">Remind</span></th>
              <th>Student</th><th>Class</th><th>Parent</th><th>Due</th>
              <th class="num">Late</th><th class="num">Total owed</th><th>Last reminder</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="d in shown" :key="d.studentId">
              <td v-if="can('fee.collect')" class="tick"><input v-model="ticked" type="checkbox" :value="d.studentId" :aria-label="`Remind ${d.name}’s family`" :disabled="d.reminders === false" /></td>
              <td><RouterLink :to="{ path: '/app/fees', query: { student: d.studentId } }">{{ d.name }}</RouterLink><br /><small>{{ d.admissionNo }}</small></td>
              <td>{{ classOf(d) }}</td>
              <td><template v-if="d.contactPhone">{{ d.contactName }}<br /><a class="phone" :href="`tel:${d.contactPhone}`">{{ localPhone(d.contactPhone) }}</a></template><small v-else>No parent added</small></td>
              <td class="when">{{ fullDay(d.earliestDue) }}<br v-if="d.daysLate" /><small v-if="d.daysLate" class="late">{{ plural(d.daysLate, 'day') }} late</small></td>
              <td class="num">{{ Number(d.lateAmount) ? rupees(d.lateAmount!) : '—' }}<br v-if="Number(d.fine)" /><small v-if="Number(d.fine)">with {{ rupees(d.fine!) }} fine</small></td>
              <td class="num"><strong>{{ rupees(d.outstanding) }}</strong></td>
              <td>
                <small v-if="d.reminders === false">Reminders off</small>
                <template v-else-if="d.remindedOn">{{ fullDay(d.remindedOn) }}<br /><small v-if="d.reminderResult">{{ REMINDER[d.reminderResult] }}</small></template>
                <small v-else>None yet</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppDialog v-if="asking" title="Send a fee reminder" @close="asking = false">
      <p v-if="preview.isPending.value" class="ui-note">Checking who can get it…</p>
      <template v-else-if="preview.data.value">
        <p v-if="!preview.data.value.alertsOn" class="ui-problem first" role="alert">Phone alerts are not switched on for this server yet, so nothing can be sent. Print the list and call these families instead.</p>
        <template v-else>
          <div v-if="preview.data.value.message" class="bubble">
            <strong>{{ preview.data.value.message.title }}</strong>
            <span>{{ preview.data.value.message.body }}</span>
          </div>
          <p class="ui-note">This appears on the parent’s phone, with their own child’s name and in the language they chose. The amount is not shown, because other people can see a phone’s screen.</p>
          <dl class="who">
            <div><dt>Will get it in the app</dt><dd>{{ preview.data.value.ready.length ? names(preview.data.value.ready) : 'Nobody' }}</dd></div>
            <div v-if="preview.data.value.byWhatsApp?.length">
              <dt>Will get it on WhatsApp</dt><dd>{{ names(preview.data.value.byWhatsApp) }}</dd>
              <dd class="words">“{{ preview.data.value.whatsappMessage }}”</dd>
              <dd v-if="preview.data.value.byWhatsApp.length > (preview.data.value.whatsappLeft ?? 0)" class="short">Only {{ preview.data.value.whatsappLeft }} WhatsApp messages are left today. Call the rest.</dd>
            </div>
            <div v-if="preview.data.value.noPhone.length"><dt>No app on their phone: call them</dt><dd>{{ names(preview.data.value.noPhone) }}</dd></div>
            <div v-if="preview.data.value.remindedToday.length"><dt>Already reminded today</dt><dd>{{ names(preview.data.value.remindedToday) }}</dd></div>
            <div v-if="preview.data.value.off.length"><dt>Reminders off</dt><dd>{{ names(preview.data.value.off) }}</dd></div>
          </dl>
        </template>
      </template>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="asking = false">Cancel</button>
        <button type="button" class="ui-btn" :disabled="!preview.data.value?.alertsOn || !going || send.isPending.value" @click="send.mutate()">
          Send {{ plural(going, 'reminder') }}
        </button>
      </div>
    </AppDialog>
  </div>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; gap: 12px 16px; margin-bottom: 16px; }
.pick .ui-field { flex: 0 1 240px; }
.after-head { margin: -8px 0 18px; }
.tick { width: 34px; }
.tick input { width: 18px; height: 18px; accent-color: var(--indigo); }
td a { color: var(--indigo); font-weight: 700; }
td a.phone { font-weight: 400; white-space: nowrap; }
.when { white-space: nowrap; }
.ui-table small.late { color: #9f1239; font-weight: 600; }
.on-paper { display: none; }
.first { margin-top: 0; }
.bubble { display: grid; gap: 3px; margin-bottom: 14px; padding: 13px 16px; border-radius: 16px; background: var(--indigo-50); color: var(--ink); font-size: 0.95rem; }
.who { display: grid; gap: 12px; margin: 0 0 14px; font-size: 0.92rem; }
.who dt { font-weight: 600; color: var(--ink); }
.who .short { color: #9f1239; font-weight: 600; }
.who dd { margin: 2px 0 0; color: var(--slate); overflow-wrap: anywhere; }

@page dues { size: A4 landscape; margin: 12mm; }
@media print {
  .dues { page: dues; }
  .ui-back, .ui-actions, .pick, .tick, .after-head { display: none; }
  .on-paper { display: inline; }
  .ui-card { padding: 0; border: 0; }
  .ui-scroll { overflow: visible; }
  .ui-table td, .ui-table th { padding: 5px 7px; font-size: 9.5pt; }
  tr { break-inside: avoid; }
  td a, td a.phone { color: inherit; text-decoration: none; }
}
</style>
