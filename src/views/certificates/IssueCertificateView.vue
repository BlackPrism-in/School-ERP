<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Plus, X } from 'lucide-vue-next'
import { certificates } from '../../api/endpoints'
import { CERTIFICATE, PROMOTION, longDay } from '../../lib/certificates'
import { OUTCOME } from '../../lib/exams'
import { problemText, rupees } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { CertificateKind } from '../../api/types'

/** The form starts with what the school already knows. Once issued, nothing on it can change. */
const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const studentId = computed(() => String(route.params.id))
const kind = computed(() => route.params.kind as CertificateKind)
const leaving = computed(() => kind.value === 'transfer')

const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['students', studentId.value, 'certificate-form']),
  queryFn: () => certificates.start(studentId.value),
  // Coming back to this tab must not wipe what was typed.
  refetchOnWindowFocus: false,
  gcTime: 0,
})

const form = ref({
  fatherName: '', motherName: '', guardianName: '', purpose: '',
  nationality: '', category: '', penNo: '', admissionClass: '', subjects: '', lastResult: '', promotion: 'during' as keyof typeof PROMOTION,
  attendance: '', appliedOn: '', leavingOn: '', reason: '', conduct: 'Good', remarks: '',
})
const extra = ref<{ label: string; value: string }[]>([])
watch(data, (d) => {
  if (!d) return
  Object.assign(form.value, {
    fatherName: d.fatherName, motherName: d.motherName, guardianName: d.guardianName,
    nationality: d.student.nationality ?? 'Indian', category: d.student.category ?? '', penNo: d.student.pen ?? '',
    subjects: d.subjects.join(', '),
    lastResult: d.lastExam ? `${d.lastExam.name}: ${OUTCOME[d.lastExam.outcome] ?? d.lastExam.outcome}` : '',
    attendance: d.attendance ? `${d.attendance.attended} of ${d.attendance.days} days` : '',
    appliedOn: d.today, leavingOn: d.today,
  })
}, { immediate: true })

const blocked = computed(() => {
  const d = data.value
  if (!d) return ''
  if (d.student.status !== 'active') return 'This student is no longer at the school.'
  if (!d.place) return 'Give this student a class first.'
  if (!d.student.dateOfBirth) return 'The date of birth is missing. Add it to the student’s record first: it is printed on the certificate.'
  return ''
})
const ready = computed(() => {
  const f = form.value
  if (![f.fatherName, f.motherName, f.guardianName].some((v) => v.trim())) return false
  return leaving.value ? Boolean(f.reason.trim() && f.conduct.trim() && f.appliedOn && f.leavingOn) : Boolean(f.purpose.trim())
})

const asking = ref(false)
const issue = useMutation({
  mutationFn: () => {
    const { purpose, ...rest } = form.value
    const { fatherName, motherName, guardianName } = rest
    return certificates.issue(studentId.value, leaving.value
      ? { kind: 'transfer', ...rest, extra: extra.value.filter((x) => x.label.trim() && x.value.trim()) }
      : { kind: 'bonafide', fatherName, motherName, guardianName, purpose })
  },
  onSuccess: async ({ id }) => {
    await router.replace(`/app/certificates/${id}`)
    for (const key of ['students', 'certificates', 'dashboard', 'attendance', 'school']) void queryClient.invalidateQueries({ queryKey: [key] })
  },
})
</script>

<template>
  <RouterLink :to="`/app/students/${studentId}`" class="ui-back"><ArrowLeft :size="16" /> Back to the student</RouterLink>
  <LoadingPanel v-if="isPending" :rows="5" label="Getting the details…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not open the form" @retry="refetch" />

  <template v-else-if="data">
    <div class="ui-head"><div><h1>{{ CERTIFICATE[kind] }}</h1><p>{{ data.student.name }}</p></div></div>
    <form class="ui-stack" @submit.prevent="issue.reset(); asking = true">
      <section class="ui-card" aria-labelledby="record">
        <div class="ui-card-head"><h2 id="record">From the school’s records</h2></div>
        <dl class="facts">
          <div><dt>Admission number</dt><dd>{{ data.student.admissionNo }}</dd></div>
          <div><dt>Date of birth</dt><dd>{{ data.student.dateOfBirth ? longDay(data.student.dateOfBirth) : 'Missing' }}</dd></div>
          <div><dt>Admitted</dt><dd>{{ data.student.admissionDate ? longDay(data.student.admissionDate) : 'Not recorded' }}</dd></div>
          <div><dt>Class</dt><dd>{{ data.place ? `${data.place.className} ${data.place.sectionName}, ${data.place.sessionName}` : 'None' }}</dd></div>
        </dl>
        <p class="ui-note">If something here is wrong, correct it on the student’s page first.</p>
        <p v-if="blocked" class="ui-problem" role="alert">{{ blocked }}</p>
        <p v-else-if="leaving && Number(data.due) > 0" class="ui-note due">
          {{ rupees(data.due) }} in fees is still due. It isn’t printed on the certificate, and you can still collect it after the student leaves.
        </p>
      </section>

      <template v-if="!blocked">
        <section class="ui-card" aria-labelledby="family">
          <div class="ui-card-head"><h2 id="family">Family</h2></div>
          <p class="ui-note">At least one name is needed.</p>
          <div class="ui-form">
            <label class="ui-field">Father’s name<input v-model="form.fatherName" maxlength="160" /></label>
            <label class="ui-field">Mother’s name<input v-model="form.motherName" maxlength="160" /></label>
            <label class="ui-field">Guardian’s name<input v-model="form.guardianName" maxlength="160" /></label>
          </div>
        </section>

        <section v-if="!leaving" class="ui-card">
          <label class="ui-field">What is it for?<input v-model="form.purpose" maxlength="160" required placeholder="Opening a bank account" /></label>
        </section>

        <template v-else>
          <section class="ui-card" aria-labelledby="leaving">
            <div class="ui-card-head"><h2 id="leaving">Leaving</h2></div>
            <div class="ui-form">
              <label class="ui-field">Asked for on<input v-model="form.appliedOn" type="date" :max="data.today" required /></label>
              <label class="ui-field">Last day at school<input v-model="form.leavingOn" type="date" :max="data.today" required /></label>
              <label class="ui-field">Conduct<input v-model="form.conduct" maxlength="80" required /></label>
              <label class="ui-field wide">Reason for leaving<input v-model="form.reason" maxlength="200" required placeholder="The family is moving to another town" /></label>
            </div>
          </section>

          <section class="ui-card" aria-labelledby="study">
            <div class="ui-card-head"><h2 id="study">Study</h2></div>
            <div class="ui-form">
              <label class="ui-field wide">Subjects studied<input v-model="form.subjects" maxlength="400" /></label>
              <label class="ui-field">Last exam and result<input v-model="form.lastResult" maxlength="200" /></label>
              <label class="ui-field">Attendance<input v-model="form.attendance" maxlength="60" /></label>
              <label class="ui-field">Passed to a higher class?
                <select v-model="form.promotion"><option v-for="(label, k) in PROMOTION" :key="k" :value="k">{{ label }}</option></select>
              </label>
              <label class="ui-field">Class when admitted<input v-model="form.admissionClass" maxlength="60" /></label>
            </div>
          </section>

          <section class="ui-card" aria-labelledby="other">
            <div class="ui-card-head"><h2 id="other">Other details</h2></div>
            <div class="ui-form">
              <label class="ui-field">Nationality<input v-model="form.nationality" maxlength="60" /></label>
              <label class="ui-field">Category (SC, ST, OBC)<input v-model="form.category" maxlength="60" /></label>
              <label class="ui-field">Permanent Education Number (PEN)<input v-model="form.penNo" maxlength="30" inputmode="numeric" /></label>
              <label class="ui-field wide">Remarks<input v-model="form.remarks" maxlength="300" /></label>
            </div>
            <div v-for="(x, i) in extra" :key="i" class="line">
              <label class="ui-field">Heading<input v-model="x.label" maxlength="60" placeholder="Games played" /></label>
              <label class="ui-field">Detail<input v-model="x.value" maxlength="200" /></label>
              <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Remove line ${i + 1}`" @click="extra.splice(i, 1)"><X :size="16" /></button>
            </div>
            <button v-if="extra.length < 8" type="button" class="ui-btn ui-btn--quiet ui-btn--small more" @click="extra.push({ label: '', value: '' })"><Plus :size="16" /> Add a line your school’s form asks for</button>
          </section>
        </template>

        <div class="ui-actions"><button class="ui-btn" :disabled="!ready">Issue certificate</button></div>
      </template>
    </form>

    <AppDialog v-if="asking" :title="`Issue the ${CERTIFICATE[kind].toLowerCase()}?`" @close="asking = false">
      <p class="ui-note">
        It gets its number and can’t be edited after this. A mistake can only be cancelled, and a new one issued.
      </p>
      <p v-if="leaving" class="ui-note"><strong>{{ data.student.name }} leaves the school’s roll</strong> and no longer appears in registers, mark sheets or new bills. Past records stay.</p>
      <p v-if="issue.isError.value" class="ui-problem" role="alert">{{ problemText(issue.error.value) }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="asking = false">Check again</button>
        <button type="button" class="ui-btn" :disabled="issue.isPending.value" @click="issue.mutate()">{{ issue.isPending.value ? 'Issuing…' : 'Issue' }}</button>
      </div>
    </AppDialog>
  </template>
</template>

<style scoped>
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px 18px; margin: 0 0 14px; }
.facts dt { color: var(--slate); font-size: 0.88rem; }
.facts dd { margin: 2px 0 0; font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.due { padding: 11px 14px; border-radius: 12px; background: var(--saffron-50); color: #7a3c05; }
.line { display: flex; flex-wrap: wrap; align-items: end; gap: 10px; margin-top: 14px; }
.line .ui-field { flex: 1 1 180px; }
.more { margin-top: 14px; }
@media (max-width: 480px) { .more { white-space: normal; } }
</style>
