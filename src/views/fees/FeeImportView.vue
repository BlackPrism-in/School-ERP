<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft } from 'lucide-vue-next'
import { fees } from '../../api/endpoints'
import { DUES_FIELDS, PLAN_FIELDS, toPlanRow } from '../../lib/fee-import'
import { fullDay, plural, rupees } from '../../lib/format'
import type { SheetRow } from '../../lib/sheet-import'
import type { OldDuesFile } from '../../api/types'
import ErrorPanel from '../../components/ErrorPanel.vue'
import ImportSheet from '../../components/ImportSheet.vue'
import TakeBackDialog from '../../components/TakeBackDialog.vue'

/** Old dues and the fee chart, from the school's own Excel lists. */
const route = useRoute()
const plans = computed(() => route.query.list === 'plans')
const queryClient = useQueryClient()
const refresh = () => queryClient.invalidateQueries({ queryKey: ['fees'] })

const title = ref('Old dues')
const dueDate = ref('')
const planDueDate = ref('')
const sendPlans = (rows: SheetRow[], dryRun: boolean) => fees.importPlans(rows.map(toPlanRow), dryRun)

const files = useQuery({ queryKey: ['fees', 'old-dues'], queryFn: fees.oldDues })
const takingBack = ref<OldDuesFile | null>(null)
</script>

<template>
  <RouterLink to="/app/fees/setup" class="ui-back"><ArrowLeft :size="16" /> Fee setup</RouterLink>

  <div class="ui-head">
    <div>
      <h1>{{ plans ? 'Import fee plans' : 'Import old dues' }}</h1>
      <p v-if="plans">Bring in your fee chart from Excel: one row for each class, one column for each fee. Nobody is billed until you bill their class.</p>
      <p v-else>Bring in what families already owe from before EduNova. Each becomes a bill you can collect, and parents see it.</p>
    </div>
  </div>

  <nav class="kinds" aria-label="What to import">
    <RouterLink :to="{ query: {} }" replace :class="{ on: !plans }" :aria-current="plans ? undefined : 'page'">Old dues</RouterLink>
    <RouterLink :to="{ query: { list: 'plans' } }" replace :class="{ on: plans }" :aria-current="plans ? 'page' : undefined">Fee plans</RouterLink>
  </nav>

  <ErrorPanel v-if="files.isError.value" :error="files.error.value" @retry="files.refetch()" />

  <ImportSheet
    v-else-if="plans" key="plans" row="row" saved="fee plan" template="Fee plans to import" with-fees :fields="PLAN_FIELDS" :template-extra="['Tuition fee', 'Exam fee']"
    :defaults="{ dueDate: planDueDate }" :send="sendPlans" @imported="refresh"
  >
    <template #options>
      <div class="ui-form"><label class="ui-field">Due date, for rows without one<input v-model="planDueDate" type="date" /></label></div>
      <p class="ui-note hint">If a class pays in parts, give it a row for each payment with its own due date.</p>
    </template>
    <template #ready="{ result }">
      <ul class="ui-rows list" tabindex="0" aria-label="Plans in this file">
        <li v-for="p in result.plans" :key="p.name"><div><strong>{{ p.name }}, {{ rupees(p.total) }}</strong><small>{{ p.className ?? 'Any class' }}, {{ p.payments > 1 ? `${p.payments} payments, the first due` : 'due' }} {{ fullDay(p.firstDue) }}</small></div></li>
      </ul>
      <p v-if="result.newFees.length" class="ui-note more">New fee types: {{ result.newFees.join(', ') }}.</p>
    </template>
    <template #done="{ again }">
      <p class="ui-note">Nobody has been billed yet. Open fee setup to bill each class.</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="again">Import another file</button>
        <RouterLink class="ui-btn" to="/app/fees/setup">See the plans</RouterLink>
      </div>
    </template>
  </ImportSheet>

  <div v-else class="ui-stack">
    <ImportSheet
      key="dues" row="row" saved="old due" template="Old dues to import" :fields="DUES_FIELDS"
      :defaults="{ title: title.trim(), dueDate }" :send="fees.importOldDues" @imported="refresh"
    >
      <template #options>
        <div class="ui-form">
          <label class="ui-field">What they are for, for rows that don’t say<input v-model="title" maxlength="80" placeholder="Fees of 2025-26" /></label>
          <label class="ui-field">Due date, for rows without one<input v-model="dueDate" type="date" /></label>
        </div>
        <p class="ui-note hint">Parents see these words on the bill. With no due date, it is due today. No late fine is added to old dues.</p>
      </template>
      <template #ready="{ result }">
        <p class="total">{{ rupees(result.total) }} <span>owed by {{ plural(result.students, 'student') }}</span></p>
        <p class="ui-note">Compare this with the total in your own list.{{ result.nothingOwed ? ` ${plural(result.nothingOwed, 'row')} with nothing owed will be left out.` : '' }}</p>
      </template>
      <template #done="{ result, again }">
        <p class="ui-note">{{ rupees(result.total) }} is now owed by {{ plural(result.students, 'student') }}. Payments go to the oldest bill first.</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="again">Import another file</button>
          <RouterLink class="ui-btn" to="/app/fees/dues">See who hasn’t paid</RouterLink>
        </div>
      </template>
    </ImportSheet>

    <section v-if="files.data.value?.data.length" class="ui-card" aria-labelledby="files">
      <h2 id="files">Brought in so far</h2>
      <ul class="ui-rows">
        <li v-for="f in files.data.value.data" :key="f.at">
          <div>
            <strong>{{ rupees(f.total) }} in {{ plural(f.bills, 'bill') }}</strong>
            <small>{{ fullDay(f.on) }}<template v-if="f.by">, by {{ f.by }}</template>. {{ Number(f.paid) ? `${rupees(f.paid)} paid so far.` : 'Nothing paid yet.' }}</small>
          </div>
          <button v-if="f.open" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Take back the old dues of ${fullDay(f.on)}, ${rupees(f.total)}`" @click="takingBack = f">Take back</button>
        </li>
      </ul>
    </section>
  </div>

  <TakeBackDialog v-if="takingBack" :file="{ at: takingBack.at, name: fullDay(takingBack.on) }" @close="takingBack = null" />
</template>

<style scoped>
.kinds { display: flex; gap: 8px; margin-bottom: 18px; }
.kinds a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border: 1px solid var(--line); border-radius: 999px; background: #fff; color: var(--ink); font-weight: 600; text-decoration: none; }
.kinds a.on { border-color: var(--indigo); background: var(--indigo); color: #fff; }
.hint { margin-top: 10px; }
.total { margin: 12px 0 4px; font: 700 1.7rem/1.2 var(--font-head); color: var(--ink); }
.total span { font: 500 1rem/1.4 var(--font-body, inherit); color: var(--slate); }
.list { max-height: 320px; overflow-y: auto; }
.more { margin-top: 10px; }
</style>
