<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, Printer } from 'lucide-vue-next'
import { family, fees } from '../../api/endpoints'
import { longDay } from '../../lib/certificates'
import { amountInWords, paidBy } from '../../lib/fees'
import { rupees } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

/** One fee receipt. The office prints two to an A4 sheet: one for the parent, one to keep. */
const route = useRoute()
const ofFamily = computed(() => route.name === 'family-receipt')
const paymentId = computed(() => String(route.params.paymentId))
const childId = computed(() => String(route.params.studentId ?? ''))
const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['fees', 'receipt', paymentId.value, childId.value]),
  queryFn: () => (ofFamily.value ? family.receipt(childId.value, paymentId.value) : fees.receipt(paymentId.value)),
})
const back = computed(() => {
  if (ofFamily.value) return { path: '/app/family', query: { child: childId.value, tab: 'fees' } }
  return data.value ? { path: '/app/fees', query: { student: data.value.student.id } } : { path: '/app/fees' }
})

const schoolCopy = ref(true)
const copies = computed(() => (ofFamily.value ? [''] : schoolCopy.value ? ['Parent’s copy', 'School’s copy'] : ['Parent’s copy']))
const numbers = computed(() => {
  const s = data.value?.school
  return s ? [s.board, s.affiliationNo && `Affiliation number ${s.affiliationNo}`, s.udiseCode && `UDISE code ${s.udiseCode}`].filter(Boolean).join('. ') : ''
})
const print = () => window.print()
</script>

<template>
  <main class="desk">
    <div class="tools">
      <RouterLink :to="back" class="ui-back"><ArrowLeft :size="16" /> {{ ofFamily ? 'Fees' : 'Back to the student’s fees' }}</RouterLink>
      <div class="ui-head">
        <div><h1>Fee receipt</h1><p v-if="data">{{ data.receiptNo }}, {{ data.student.name }}, {{ rupees(data.amount) }}</p></div>
        <button type="button" class="ui-btn" :disabled="!data" @click="print"><Printer :size="17" /> Print or save as PDF</button>
      </div>
      <label v-if="data && !ofFamily" class="ui-check"><input v-model="schoolCopy" type="checkbox" /> Print a second copy for the school, on the same sheet</label>
      <LoadingPanel v-if="isPending" :rows="6" label="Opening the receipt…" />
      <ErrorPanel v-else-if="isError" :error="error" context="Could not open this receipt" @retry="refetch" />
    </div>

    <div v-if="data" class="sheet">
      <article v-for="copy in copies" :key="copy" class="paper" :aria-label="copy || 'Fee receipt'">
        <!-- Not a <header>: the site hides those when printing. -->
        <div class="top">
          <h2>{{ data.school.name }}</h2>
          <p v-if="data.school.address || data.school.phone">{{ [data.school.address, data.school.phone && `Phone ${data.school.phone}`].filter(Boolean).join('. ') }}</p>
          <p v-if="numbers">{{ numbers }}</p>
        </div>
        <h3>Fee receipt<small v-if="data.cancelled" class="stamp">Cancelled</small><small v-else-if="data.test" class="stamp">Test, no real money</small><small v-if="copy">{{ copy }}</small></h3>

        <dl>
          <div><dt>Receipt number</dt><dd>{{ data.receiptNo }}</dd></div>
          <div><dt>Date</dt><dd>{{ longDay(data.paidOn) }}</dd></div>
          <div><dt>Student</dt><dd>{{ data.student.name }}</dd></div>
          <div><dt>Admission number</dt><dd>{{ data.student.admissionNo }}</dd></div>
          <div><dt>Class</dt><dd>{{ data.student.className }} {{ data.student.sectionName }}<template v-if="data.student.rollNo">, roll number {{ data.student.rollNo }}</template></dd></div>
          <div><dt>School year</dt><dd>{{ data.sessionName }}</dd></div>
          <div v-if="data.student.guardianName"><dt>Parent or guardian</dt><dd>{{ data.student.guardianName }}</dd></div>
          <div><dt>Paid by</dt><dd>{{ paidBy(data.method) }}<template v-if="data.referenceNo">, {{ data.referenceNo }}</template></dd></div>
        </dl>

        <table>
          <thead><tr><th>Paid for</th><th>Bill</th><th class="num">Amount</th></tr></thead>
          <tbody>
            <tr v-for="l in data.lines" :key="l.invoiceNo"><td>{{ l.title ?? 'School fees' }}</td><td>{{ l.invoiceNo }}</td><td class="num">{{ rupees(l.amount) }}</td></tr>
            <tr v-if="data.unallocated"><td colspan="2">Paid more than was due. The school office will return this.</td><td class="num">{{ rupees(data.unallocated) }}</td></tr>
          </tbody>
          <tfoot><tr><td colspan="2">Total received</td><td class="num">{{ rupees(data.amount) }}</td></tr></tfoot>
        </table>
        <p class="words">{{ amountInWords(data.amount) }}</p>
        <p v-if="data.convenienceFee" class="small">A convenience fee of {{ rupees(data.convenienceFee) }} was also paid for using online payment. It is not part of the school fee.</p>
        <p v-if="data.cancelled" class="small"><strong>Cancelled on {{ longDay(data.cancelled.on) }}, number {{ data.cancelled.number }}.</strong> {{ data.cancelled.reason }}</p>

        <p v-if="data.online" class="small end">Paid online, so no signature is needed.</p>
        <div v-else class="signs"><span v-if="data.receivedBy" class="by">Received by {{ data.receivedBy }}</span><span class="line">Signature and school stamp</span></div>
      </article>
    </div>
  </main>
</template>

<style scoped>
.desk { min-height: 100vh; padding: 24px 18px 60px; background: #e9ecf3; }
.tools { max-width: 210mm; margin: 0 auto 20px; }
.sheet { max-width: 210mm; margin: 0 auto; background: #fff; color: #171a2b; font: 400 10.5pt/1.4 var(--font-body); }
.paper { padding: 9mm 12mm; }
.paper + .paper { border-top: 0.3mm dashed #6b7186; }
.top { padding-bottom: 3mm; border-bottom: 0.6mm solid var(--indigo); text-align: center; }
.top h2 { margin: 0; font: 700 17pt/1.15 var(--font-head); color: var(--indigo-dark); }
.top p { margin: 1mm 0 0; font-size: 9.5pt; }
h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 1mm 4mm; margin: 4mm 0 3mm; font: 700 13.5pt/1.2 var(--font-head); }
h3 small { font: 400 10pt/1.3 var(--font-body); color: #4b5166; }
h3 small:last-child:not(.stamp) { margin-left: auto; }
h3 .stamp { padding: 0.3mm 2.5mm; border: 0.5mm solid #9f1239; border-radius: 2mm; color: #9f1239; font-weight: 600; }
dl { display: grid; grid-template-columns: 1fr 1fr; gap: 1.2mm 8mm; margin: 0 0 4mm; }
dl > div { display: flex; gap: 3mm; }
dt { flex: none; color: #4b5166; }
dd { margin: 0; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
table { width: 100%; min-width: 0; border-collapse: collapse; }
th, td { padding: 1.4mm 2.5mm; border: 0.25mm solid #a9afc4; text-align: left; font: 400 10.5pt/1.35 var(--font-body); color: inherit; text-transform: none; letter-spacing: 0; overflow-wrap: anywhere; }
th, tfoot td { font-weight: 600; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.words { margin: 2.5mm 0 0; font-weight: 600; }
.small { margin: 2mm 0 0; font-size: 9.5pt; }
.end { margin-top: 5mm; }
.signs { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 4mm 8mm; margin-top: 13mm; font-size: 9.5pt; }
.signs .line { flex: 0 1 65mm; margin-left: auto; padding-top: 1mm; border-top: 0.25mm solid #171a2b; text-align: center; }

@media screen and (max-width: 640px) {
  .desk { padding: 18px 10px 40px; }
  .paper { padding: 18px 14px; }
  dl { grid-template-columns: 1fr; }
}
@page receipt { size: A4; margin: 8mm 10mm; }
@media print {
  .tools { display: none; }
  .desk { min-height: 0; padding: 0; background: none; }
  .sheet { page: receipt; max-width: none; }
  .paper { padding: 4mm 2mm; }
  .paper + .paper { margin-top: 4mm; padding-top: 8mm; }
  .paper, tr, .signs { break-inside: avoid; }
}
</style>
