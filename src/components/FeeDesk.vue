<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { Printer } from 'lucide-vue-next'
import { fees } from '../api/endpoints'
import { paidBy } from '../lib/fees'
import ErrorPanel from './ErrorPanel.vue'

/** The accountant's day: the daybook to cash up against, and who still owes. */
const props = defineProps<{ today: string }>()

const date = ref(props.today)
const daybook = useQuery({
  queryKey: computed(() => ['fees', 'daybook', date.value]),
  queryFn: () => fees.daybook(date.value),
  enabled: computed(() => Boolean(date.value)),
})
const dues = useQuery({ queryKey: ['fees', 'outstanding'], queryFn: fees.outstanding })

const PAGE = 20
const showAll = ref(false)
const owing = computed(() => dues.data.value?.data ?? [])
const shown = computed(() => (showAll.value ? owing.value : owing.value.slice(0, PAGE)))

/** Display only; every total comes from the server. */
const rupees = (v: string) =>
  '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 })
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const print = () => window.print()
</script>

<template>
  <section class="desk" aria-labelledby="daybook">
    <div class="head">
      <h2 id="daybook">Daybook</h2>
      <label>Date <input v-model="date" type="date" :max="today" /></label>
      <button type="button" @click="print"><Printer :size="16" /> Print</button>
    </div>
    <p v-if="daybook.isPending.value" class="note">Loading payments…</p>
    <ErrorPanel v-else-if="daybook.isError.value" :error="daybook.error.value" @retry="daybook.refetch()" />
    <template v-else-if="daybook.data.value">
      <p v-if="!daybook.data.value.payments.length" class="note">No payments on this day.</p>
      <template v-else>
        <p class="totals">
          <strong>{{ rupees(daybook.data.value.totals.collected) }}</strong> collected
          <span v-for="m in daybook.data.value.byMethod" :key="m.method">{{ paidBy(m.method) }} {{ rupees(m.total) }} ({{ m.count }})</span>
        </p>
        <div class="scroll" tabindex="0" role="region" aria-label="Payments on this day">
          <table>
            <thead><tr><th>Receipt</th><th>Student</th><th>Paid by</th><th>Collected by</th><th class="num">Amount</th></tr></thead>
            <tbody>
              <tr v-for="p in daybook.data.value.payments" :key="p.receiptNo">
                <td><RouterLink v-if="p.id" class="number" :to="{ name: 'receipt', params: { paymentId: p.id } }">{{ p.receiptNo }}</RouterLink><template v-else>{{ p.receiptNo }}</template></td>
                <td>{{ p.studentName }} <small>{{ p.admissionNo }}</small></td>
                <td>{{ paidBy(p.method) }}</td>
                <td>{{ p.collectedBy ?? '—' }}</td>
                <td class="num">{{ rupees(p.amount) }}<small v-if="p.status !== 'completed'"> {{ p.status }}</small></td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </template>
  </section>

  <section class="desk" aria-labelledby="dues">
    <div class="head"><h2 id="dues">Fees still due</h2><RouterLink class="all" to="/app/fees/dues">Print, export or remind</RouterLink></div>
    <p v-if="dues.isPending.value" class="note">Loading dues…</p>
    <ErrorPanel v-else-if="dues.isError.value" :error="dues.error.value" @retry="dues.refetch()" />
    <p v-else-if="!owing.length" class="note">Nobody owes anything.</p>
    <template v-else>
      <div class="scroll" tabindex="0" role="region" aria-label="Students with fees due">
        <table>
          <thead><tr><th>Student</th><th>Class</th><th>Due since</th><th class="num">Amount</th><th><span class="sr">Action</span></th></tr></thead>
          <tbody>
            <tr v-for="d in shown" :key="d.studentId">
              <td>{{ d.name }} <small>{{ d.admissionNo }}</small></td>
              <td>{{ d.className }} {{ d.sectionName }}</td>
              <td :class="{ late: d.overdue }">{{ day(d.earliestDue) }}{{ d.overdue ? ', overdue' : '' }}</td>
              <td class="num">{{ rupees(d.outstanding) }}</td>
              <td class="num"><RouterLink :to="{ path: '/app/fees', query: { student: d.studentId } }" :aria-label="`Collect from ${d.name}`">Collect</RouterLink></td>
            </tr>
          </tbody>
        </table>
      </div>
      <button v-if="owing.length > PAGE" type="button" class="more" @click="showAll = !showAll">
        {{ showAll ? 'Show fewer' : `Show all ${owing.length} students` }}
      </button>
    </template>
  </section>
</template>

<style scoped>
.desk { background: #fff; border: 1px solid var(--line); border-radius: 24px; padding: 22px; min-width: 0; }
.head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 12px; }
h2 { font-family: var(--font-head); font-size: 1.15rem; margin: 0 auto 0 0; color: var(--ink); }
.head label { color: var(--slate); font-size: 0.9rem; display: inline-flex; align-items: center; gap: 8px; }
.head input { padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; font: inherit; color: var(--ink); background: #fff; }
button { display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 999px; border: 1px solid #c9cfee; background: #fff; color: var(--indigo); font: inherit; font-weight: 600; cursor: pointer; }
.more { margin-top: 14px; }
.all { color: var(--indigo); font-weight: 600; font-size: 0.92rem; }
.note { margin: 0; color: var(--slate); }
.totals { margin: 0 0 12px; color: var(--slate); display: flex; flex-wrap: wrap; gap: 4px 18px; align-items: baseline; }
.totals strong { font-family: var(--font-head); font-size: 1.4rem; color: var(--ink); }
.scroll { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
th { font-size: 0.8rem; padding: 10px 12px; text-align: left; text-transform: none; letter-spacing: 0; }
td { padding: 11px 12px; border-top: 1px solid var(--line); color: var(--ink); font-size: 0.92rem; }
td small { color: var(--slate); }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.late { color: #9f1239; font-weight: 600; }
td a { color: var(--indigo); font-weight: 700; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
@media print { button, .all, .head label, td a:not(.number) { display: none; } .scroll { overflow: visible; } }
</style>
