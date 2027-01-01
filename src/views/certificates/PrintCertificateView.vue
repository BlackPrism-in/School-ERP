<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Printer } from 'lucide-vue-next'
import { certificates } from '../../api/endpoints'
import { CERTIFICATE, PROMOTION, dateInWords, longDay } from '../../lib/certificates'
import { problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

/** One certificate, as it was issued, laid out for A4. */
const route = useRoute()
const queryClient = useQueryClient()
const id = computed(() => String(route.params.id))
const { data, isPending, isError, error, refetch } = useQuery({ queryKey: computed(() => ['certificates', id.value]), queryFn: () => certificates.get(id.value) })
const d = computed(() => data.value?.details)
const duplicate = ref(false)

const withWords = (iso: string) => `${longDay(iso)} (${dateInWords(iso)})`
const heading = computed(() => {
  const s = d.value?.school
  return s ? [s.board, s.affiliationNo && `Affiliation number ${s.affiliationNo}`, s.udiseCode && `UDISE code ${s.udiseCode}`].filter(Boolean).join('. ') : ''
})
const family = computed(() => [d.value?.fatherName, d.value?.motherName].filter(Boolean).join(' and ') || d.value?.guardianName)

/** An empty line is filled with a dash, so nothing can be written in later. */
const rows = computed<[string, string][]>(() => {
  const c = d.value
  if (!c) return []
  const all: [string, string | null | undefined, optional?: boolean][] = [
    ['Name of the student', c.studentName],
    ['Admission number', c.admissionNo],
    ['Permanent Education Number (PEN)', c.penNo, true],
    ['Father’s name', c.fatherName],
    ['Mother’s name', c.motherName],
    ['Guardian’s name', c.guardianName, true],
    ['Date of birth', withWords(c.dateOfBirth)],
    ['Nationality', c.nationality],
    ['Category', c.category],
    ['Date of admission', c.admissionDate && longDay(c.admissionDate)],
    ['Class when admitted', c.admissionClass],
    ['Class last studied in', `${c.className} ${c.sectionName}, ${c.sessionName}`],
    ['Subjects studied', c.subjects],
    ['Last exam and result', c.lastResult],
    ['Passed to a higher class', c.promotion && PROMOTION[c.promotion]],
    ['Attendance', c.attendance],
    ['Conduct', c.conduct],
    ['Certificate asked for on', c.appliedOn && longDay(c.appliedOn)],
    ['Last day at school', c.leavingOn && longDay(c.leavingOn)],
    ['Reason for leaving', c.reason],
    ...(c.extra ?? []).map((x): [string, string] => [x.label, x.value]),
    ['Remarks', c.remarks],
  ]
  return all.filter(([, v, optional]) => v || !optional).map(([k, v]) => [k, v || '—'])
})

const cancelling = ref(false)
const reason = ref('')
const cancel = useMutation({
  mutationFn: () => certificates.cancel(id.value, reason.value.trim()),
  onSuccess: async () => {
    cancelling.value = false
    for (const key of ['certificates', 'students', 'dashboard', 'attendance', 'school']) await queryClient.invalidateQueries({ queryKey: [key] })
  },
})
const print = () => window.print()
</script>

<template>
  <main class="desk">
    <div class="tools">
      <RouterLink to="/app/certificates" class="ui-back"><ArrowLeft :size="16" /> All certificates</RouterLink>
      <LoadingPanel v-if="isPending" :rows="6" label="Opening the certificate…" />
      <ErrorPanel v-else-if="isError" :error="error" context="Could not open this certificate" @retry="refetch" />
      <template v-else-if="data">
        <div class="ui-head">
          <div><h1>{{ CERTIFICATE[data.kind] }}</h1><p>{{ data.studentName }}, {{ data.number }}. Print it, then sign and stamp it.</p></div>
          <button v-if="!data.cancelled" type="button" class="ui-btn ui-btn--danger" @click="reason = ''; cancel.reset(); cancelling = true">Cancel certificate</button>
          <button type="button" class="ui-btn" @click="print"><Printer :size="17" /> Print or save as PDF</button>
        </div>
        <p v-if="data.cancelled" class="ui-problem">Cancelled: {{ data.cancelReason }}</p>
        <label v-else class="ui-check"><input v-model="duplicate" type="checkbox" /> This is a second copy: print “Duplicate” on it</label>
      </template>
    </div>

    <div v-if="data && d" class="scroll" tabindex="0" role="region" :aria-label="CERTIFICATE[data.kind]">
      <article class="sheet" :class="data.kind">
        <!-- Not a <header>: the site hides those when printing. -->
        <div class="top">
          <h2>{{ d.school.name }}</h2>
          <p v-if="d.school.address || d.school.phone">{{ [d.school.address, d.school.phone && `Phone ${d.school.phone}`].filter(Boolean).join('. ') }}</p>
          <p v-if="heading">{{ heading }}</p>
        </div>
        <h3>{{ CERTIFICATE[data.kind] }}<small v-if="data.cancelled">Cancelled</small><small v-else-if="duplicate">Duplicate</small></h3>
        <p class="numbers"><span>Number <strong>{{ data.number }}</strong></span><span>Date <strong>{{ longDay(data.issuedOn) }}</strong></span></p>

        <table v-if="data.kind === 'transfer'">
          <tbody><tr v-for="([k, v], i) in rows" :key="i"><th scope="row">{{ k }}</th><td>{{ v }}</td></tr></tbody>
        </table>
        <div v-else class="letter">
          <p>
            This is to certify that <strong>{{ d.studentName }}</strong><template v-if="family">, child of <strong>{{ family }}</strong>,</template>
            is a student of this school in <strong>{{ d.className }} {{ d.sectionName }}</strong> for the school year <strong>{{ d.sessionName }}</strong>.
          </p>
          <p>The admission number is <strong>{{ d.admissionNo }}</strong>. The date of birth in the school’s records is <strong>{{ withWords(d.dateOfBirth) }}</strong>.</p>
          <p>This certificate is given at the family’s request for: {{ d.purpose }}.</p>
        </div>

        <p v-if="data.kind === 'transfer'" class="true">These details agree with the school’s records.</p>
        <div class="signs">
          <template v-if="data.kind === 'transfer'"><span>Class teacher</span><span>Checked by</span></template>
          <span class="head">Principal, with school seal</span>
        </div>
      </article>
    </div>

    <AppDialog v-if="cancelling && data" title="Cancel this certificate?" @close="cancelling = false">
      <form class="ui-stack" @submit.prevent="cancel.mutate()">
        <p class="ui-note">
          Take the paper back first if you can. The number is not used again.
          <template v-if="data.kind === 'transfer'"> {{ data.studentName }} goes back into their class.</template>
        </p>
        <label class="ui-field">Why?<input v-model="reason" maxlength="300" required placeholder="The name was spelled wrong" /></label>
        <p v-if="cancel.isError.value" class="ui-problem" role="alert">{{ problemText(cancel.error.value) }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="cancelling = false">Keep it</button>
          <button class="ui-btn ui-btn--danger" :disabled="reason.trim().length < 3 || cancel.isPending.value">Cancel certificate</button>
        </div>
      </form>
    </AppDialog>
  </main>
</template>

<style scoped>
.desk { min-height: 100vh; padding: 24px 18px 60px; background: #e9ecf3; }
.tools { max-width: 210mm; margin: 0 auto 20px; }
.scroll { overflow-x: auto; display: grid; justify-content: safe center; }
.sheet { display: flex; flex-direction: column; width: 210mm; min-height: 297mm; padding: 16mm; background: #fff; color: #171a2b; font: 400 11pt/1.4 var(--font-body); }
.top { padding-bottom: 5mm; border-bottom: 0.6mm solid var(--indigo); text-align: center; }
.top h2 { margin: 0; font: 700 23pt/1.15 var(--font-head); color: var(--indigo-dark); }
.top p { margin: 1mm 0 0; font-size: 10pt; }
h3 { display: flex; align-items: center; justify-content: center; gap: 4mm; margin: 6mm 0 4mm; font: 700 16pt/1.2 var(--font-head); }
h3 small { padding: 0.5mm 3mm; border: 0.5mm solid #9f1239; border-radius: 2mm; color: #9f1239; font-size: 12pt; }
.numbers { display: flex; justify-content: space-between; margin: 0 0 4mm; }
table { width: 100%; min-width: 0; border-collapse: collapse; }
th, td { padding: 1.35mm 3mm; border: 0.25mm solid #a9afc4; text-align: left; vertical-align: top; font: 400 10.5pt/1.35 var(--font-body); color: inherit; text-transform: none; letter-spacing: 0; overflow-wrap: anywhere; }
th { width: 68mm; color: #4b5166; }
td { font-weight: 600; }
.letter { margin-top: 8mm; font-size: 13pt; line-height: 1.9; }
.letter p { margin: 0 0 6mm; }
.true { margin: 5mm 0 0; }
.signs { display: flex; gap: 12mm; margin-top: auto; padding-top: 24mm; }
.signs span { flex: 1; padding-top: 1.5mm; border-top: 0.25mm solid #171a2b; text-align: center; font-size: 10pt; }
.bonafide .signs { margin-top: 10mm; padding-top: 32mm; justify-content: flex-end; }
.bonafide .signs .head { flex: 0 0 70mm; }

@page certificate { size: A4; margin: 12mm 14mm; }
@media print {
  .tools { display: none; }
  .desk { min-height: 0; padding: 0; background: none; }
  .scroll { display: block; overflow: visible; }
  .sheet { page: certificate; display: block; width: auto; min-height: 0; padding: 0 0.5mm; }
  .transfer h3 { margin: 4mm 0 3mm; }
  .transfer th, .transfer td { padding: 0.95mm 3mm; font-size: 10pt; line-height: 1.3; }
  .transfer .true { margin-top: 3mm; }
  .transfer .signs { padding-top: 17mm; }
  /* A signature never stands alone on a second sheet. */
  tr, .signs { break-inside: avoid; }
  tr:nth-last-child(-n + 3), .true { break-after: avoid; }
}
</style>
