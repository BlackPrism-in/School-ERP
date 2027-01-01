<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft, Pencil, Plus } from 'lucide-vue-next'
import { school, staff } from '../../api/endpoints'
import { can, currentUser } from '../../session'
import { isMobile, problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const id = computed(() => String(route.params.id))

const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['staff', 'one', id.value]),
  queryFn: () => staff.get(id.value),
})
const fullName = computed(() => [data.value?.firstName, data.value?.lastName].filter(Boolean).join(' '))
const refresh = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: ['staff'] }),
    queryClient.invalidateQueries({ queryKey: ['school', 'sections'] }),
  ])

// --------------------------------------------------------------- details

const editing = ref(false)
const form = ref({ firstName: '', lastName: '', employeeNo: '', designation: '', phone: '', email: '', isTeaching: true })
const saveError = ref('')

function edit() {
  const s = data.value!
  form.value = {
    firstName: s.firstName, lastName: s.lastName ?? '', employeeNo: s.employeeNo, designation: s.designation ?? '',
    phone: s.phone ?? '', email: s.email ?? '', isTeaching: s.isTeaching,
  }
  saveError.value = ''
  editing.value = true
}
const phoneChanges = computed(() => Boolean(data.value?.userId) && form.value.phone.trim() !== (data.value?.phone ?? ''))
const phoneOk = computed(() => (form.value.phone.trim() ? isMobile(form.value.phone) : !data.value?.userId))

const save = useMutation({
  mutationFn: () => {
    const f = form.value
    return staff.update(id.value, {
      firstName: f.firstName.trim(), lastName: f.lastName.trim() || null, employeeNo: f.employeeNo.trim(),
      designation: f.designation.trim() || null, email: f.email.trim() || null, isTeaching: f.isTeaching,
      // Only when it was changed: this number is how they sign in.
      ...(f.phone.trim() !== (data.value?.phone ?? '') ? { phone: f.phone.trim() || null } : {}),
    })
  },
  onSuccess: async () => {
    editing.value = false
    await refresh()
  },
  onError: (e) => (saveError.value = problemText(e)),
})

// ---------------------------------------------------- classes they teach

const canAssign = computed(() => can('settings.manage'))
const sections = useQuery({ queryKey: ['school', 'sections'], queryFn: () => school.sections(), enabled: canAssign })
const subjects = useQuery({ queryKey: ['school', 'subjects'], queryFn: school.subjects, enabled: canAssign })
const teach = ref({ sectionId: '', subjectId: '' })
const teachError = ref('')
watch(teach, () => (teachError.value = ''), { deep: true })

const assign = useMutation({
  mutationFn: () => staff.assign(id.value, teach.value),
  onSuccess: async () => {
    teach.value = { sectionId: teach.value.sectionId, subjectId: '' }
    await refresh()
  },
  onError: (e) => (teachError.value = problemText(e)),
})
const unassign = useMutation({
  mutationFn: (assignmentId: string) => staff.unassign(assignmentId),
  onSuccess: refresh,
  onError: (e) => (teachError.value = problemText(e)),
})

// ---------------------------------------------------------- leaving

const leaving = ref(false)
const leaveError = ref('')
const markLeft = useMutation({
  mutationFn: () => staff.markLeft(id.value),
  onSuccess: async () => {
    await refresh()
    router.push('/app/staff')
  },
  onError: (e) => (leaveError.value = problemText(e)),
})
</script>

<template>
  <RouterLink to="/app/staff" class="ui-back"><ArrowLeft :size="16" /> All staff</RouterLink>
  <LoadingPanel v-if="isPending" :rows="4" label="Loading staff member…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not load this staff member" @retry="refetch" />

  <template v-else-if="data">
    <div class="ui-head">
      <div>
        <h1>{{ fullName }}</h1>
        <p>{{ data.designation ?? (data.isTeaching ? 'Teacher' : 'Staff') }}, employee {{ data.employeeNo }}</p>
      </div>
      <button v-if="can('staff.write')" class="ui-btn ui-btn--quiet" type="button" @click="edit"><Pencil :size="16" /> Edit details</button>
    </div>

    <div class="ui-split">
      <section class="ui-card" aria-labelledby="details">
        <div class="ui-card-head"><h2 id="details">Details</h2></div>
        <ul class="ui-rows">
          <li><div><small>Mobile number</small><strong>{{ data.phone ?? 'Not recorded' }}</strong></div></li>
          <li><div><small>Email</small><strong>{{ data.email ?? 'Not recorded' }}</strong></div></li>
          <li>
            <div>
              <small>Sign-in</small>
              <strong v-if="data.userId">{{ data.accountStatus === 'active' ? data.phone ? 'Can sign in with a WhatsApp code' : 'Can sign in with email and password' : 'Login switched off' }}</strong>
              <strong v-else>No login yet</strong>
            </div>
            <RouterLink v-if="!data.userId && can('user.manage')" class="ui-btn ui-btn--quiet ui-btn--small" :to="{ path: '/app/staff', query: { login: data.id } }">Create login</RouterLink>
          </li>
          <li v-if="data.classTeacherOf.length">
            <div><small>Class teacher of</small><strong>{{ data.classTeacherOf.map((c) => `${c.className} ${c.name}`).join(', ') }}</strong></div>
          </li>
        </ul>
      </section>

      <section v-if="data.isTeaching" class="ui-card" aria-labelledby="teaches">
        <div class="ui-card-head"><h2 id="teaches">Classes and subjects</h2></div>
        <p class="ui-note">They can take the register, set homework and enter marks for these.</p>
        <p v-if="!data.assignments.length" class="ui-note">None yet this year.</p>
        <ul v-else class="ui-rows">
          <li v-for="a in data.assignments" :key="a.id">
            <div><strong>{{ a.className }} {{ a.sectionName }}</strong><small>{{ a.subjectName }}</small></div>
            <button v-if="canAssign" type="button" class="ui-btn ui-btn--danger ui-btn--small" :disabled="unassign.isPending.value"
              :aria-label="`Remove ${a.subjectName} in ${a.className} ${a.sectionName}`" @click="unassign.mutate(a.id)">Remove</button>
          </li>
        </ul>
        <form v-if="canAssign" class="ui-form add" @submit.prevent="assign.mutate()">
          <label class="ui-field">Class
            <select v-model="teach.sectionId" required>
              <option value="" disabled>Choose…</option>
              <option v-for="s in sections.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }}</option>
            </select>
          </label>
          <label class="ui-field">Subject
            <select v-model="teach.subjectId" required>
              <option value="" disabled>Choose…</option>
              <option v-for="s in subjects.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.name }}</option>
            </select>
          </label>
          <button class="ui-btn" :disabled="!teach.sectionId || !teach.subjectId || assign.isPending.value"><Plus :size="16" /> Add</button>
        </form>
        <p v-if="teachError" class="ui-problem" role="alert">{{ teachError }}</p>
      </section>
    </div>

    <p v-if="can('staff.write') && data.userId !== currentUser?.id" class="leave">
      <button type="button" class="ui-btn ui-btn--danger" @click="leaveError = ''; leaving = true">Mark as left</button>
    </p>

    <AppDialog v-if="editing" title="Edit details" @close="editing = false">
      <form class="ui-form" @submit.prevent="save.mutate()">
        <label class="ui-field">First name<input v-model="form.firstName" required maxlength="80" /></label>
        <label class="ui-field">Last name<input v-model="form.lastName" maxlength="80" /></label>
        <label class="ui-field">Employee number<input v-model="form.employeeNo" required maxlength="40" /></label>
        <label class="ui-field">Designation<input v-model="form.designation" maxlength="80" /></label>
        <label class="ui-field">Mobile number<input v-model="form.phone" type="tel" inputmode="tel" maxlength="16" /></label>
        <label class="ui-field">Email<input v-model="form.email" type="email" maxlength="254" /></label>
        <label class="ui-check wide"><input v-model="form.isTeaching" type="checkbox" /> Teaching staff</label>
        <p v-if="phoneChanges" class="ui-note">They sign in with this number. Changing it signs them out and sends future codes to the new one.</p>
        <p v-if="saveError" class="ui-problem" role="alert">{{ saveError }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="editing = false">Cancel</button>
          <button class="ui-btn" :disabled="!form.firstName.trim() || !form.employeeNo.trim() || !phoneOk || save.isPending.value">Save changes</button>
        </div>
      </form>
    </AppDialog>

    <AppDialog v-if="leaving" :title="`Mark ${fullName} as left?`" @close="leaving = false">
      <p class="ui-note">Their login stops working straight away. Registers and marks they entered stay as they are.</p>
      <p v-if="leaveError" class="ui-problem" role="alert">{{ leaveError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="leaving = false">Cancel</button>
        <button type="button" class="ui-btn ui-btn--danger" :disabled="markLeft.isPending.value" @click="markLeft.mutate()">Mark as left</button>
      </div>
    </AppDialog>
  </template>
</template>

<style scoped>
.add { margin-top: 14px; padding-top: 16px; border-top: 1px solid var(--line); }
.leave { margin: 22px 0 0; }
</style>
