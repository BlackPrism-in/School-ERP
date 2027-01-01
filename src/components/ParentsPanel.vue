<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Plus } from 'lucide-vue-next'
import { onboarding } from '../api/endpoints'
import { can } from '../session'
import { isMobile, problemText } from '../lib/format'
import AppDialog from './AppDialog.vue'
import type { Guardian } from '../api/types'

/** Who looks after this student. The mobile number is how a parent signs in. */
const props = defineProps<{ studentId: string; studentName: string }>()
const queryClient = useQueryClient()
const key = computed(() => ['students', props.studentId, 'guardians'])
const list = useQuery({ queryKey: key, queryFn: () => onboarding.guardians(props.studentId) })
const people = computed(() => list.data.value?.data ?? [])
const refresh = () => queryClient.invalidateQueries({ queryKey: key.value })
const nameOf = (g: Guardian) => [g.firstName, g.lastName].filter(Boolean).join(' ')
const RELATION = { father: 'Father', mother: 'Mother', guardian: 'Guardian', other: 'Other' }

const adding = ref(false)
const form = ref({ firstName: '', lastName: '', phone: '', relation: 'mother', isPrimaryContact: false })
const addError = ref('')
function startAdd() {
  form.value = { firstName: '', lastName: '', phone: '', relation: 'mother', isPrimaryContact: !people.value.length }
  addError.value = ''
  adding.value = true
}
const add = useMutation({
  mutationFn: () => onboarding.addGuardian(props.studentId, {
    firstName: form.value.firstName.trim(), phone: form.value.phone.trim(), relation: form.value.relation,
    isPrimaryContact: form.value.isPrimaryContact,
    ...(form.value.lastName.trim() ? { lastName: form.value.lastName.trim() } : {}),
  }),
  onSuccess: async () => { adding.value = false; await refresh() },
  onError: (e) => (addError.value = problemText(e)),
})

const whatsappError = ref('')
const whatsapp = useMutation({
  mutationFn: (v: { id: string; on: boolean }) => onboarding.setWhatsapp(props.studentId, v.id, v.on),
  onMutate: () => (whatsappError.value = ''),
  onError: (e) => (whatsappError.value = problemText(e)),
  onSettled: refresh,
})

const removing = ref<Guardian | null>(null)
const removeError = ref('')
const remove = useMutation({
  mutationFn: () => onboarding.removeGuardian(props.studentId, removing.value!.id),
  onSuccess: async () => { removing.value = null; await refresh() },
  onError: (e) => (removeError.value = problemText(e)),
})
</script>

<template>
  <section class="ui-card" aria-labelledby="parents">
    <div class="ui-card-head">
      <h2 id="parents">Parents and guardians</h2>
      <button v-if="can('student.write')" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="startAdd"><Plus :size="16" /> Add parent</button>
    </div>
    <p v-if="list.isPending.value" class="ui-note">Loading…</p>
    <p v-else-if="list.isError.value" class="ui-problem" role="alert">{{ problemText(list.error.value) }}</p>
    <p v-else-if="!people.length" class="ui-note">Nobody yet. Add a parent’s mobile number so they can sign in and see attendance, homework and fees.</p>
    <ul v-else class="ui-rows">
      <li v-for="g in people" :key="g.id">
        <div><strong>{{ nameOf(g) }}</strong><small>{{ RELATION[g.relation] }}, {{ g.phone }}</small></div>
        <span v-if="g.isPrimaryContact" class="ui-chip">First to call</span>
        <label v-if="g.whatsappAlerts !== undefined && can('student.write')" class="ui-check">
          <input type="checkbox" :checked="g.whatsappAlerts" :disabled="whatsapp.isPending.value" :aria-label="`WhatsApp alerts for ${nameOf(g)}`" @change="whatsapp.mutate({ id: g.id, on: ($event.target as HTMLInputElement).checked })" /> WhatsApp alerts
        </label>
        <button v-if="can('student.write')" type="button" class="ui-btn ui-btn--danger ui-btn--small" :aria-label="`Remove ${nameOf(g)}`" @click="removeError = ''; removing = g">Remove</button>
      </li>
    </ul>
    <p v-if="whatsappError" class="ui-problem" role="alert">{{ whatsappError }}</p>

    <AppDialog v-if="adding" title="Add a parent or guardian" @close="adding = false">
      <form class="ui-form" @submit.prevent="add.mutate()">
        <label class="ui-field">Mobile number<input v-model="form.phone" type="tel" inputmode="tel" maxlength="16" required placeholder="98765 43210" /></label>
        <label class="ui-field">Relation
          <select v-model="form.relation"><option v-for="(label, k) in RELATION" :key="k" :value="k">{{ label }}</option></select>
        </label>
        <label class="ui-field">First name<input v-model="form.firstName" maxlength="80" required /></label>
        <label class="ui-field">Last name<input v-model="form.lastName" maxlength="80" /></label>
        <label class="ui-check wide"><input v-model="form.isPrimaryContact" type="checkbox" /> Call this person first</label>
        <p class="ui-note">They sign in with a WhatsApp code sent to this number. If the number already belongs to a parent here, such as a brother or sister’s, that parent is linked and keeps their name.</p>
        <p v-if="addError" class="ui-problem" role="alert">{{ addError }}</p>
        <div class="ui-actions">
          <button type="button" class="ui-btn ui-btn--quiet" @click="adding = false">Cancel</button>
          <button class="ui-btn" :disabled="!form.firstName.trim() || !isMobile(form.phone) || add.isPending.value">Add parent</button>
        </div>
      </form>
    </AppDialog>

    <AppDialog v-if="removing" :title="`Remove ${nameOf(removing)}?`" @close="removing = null">
      <p class="ui-note">They will no longer see {{ studentName }} when they sign in.</p>
      <p v-if="removeError" class="ui-problem" role="alert">{{ removeError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="removing = null">Cancel</button>
        <button type="button" class="ui-btn ui-btn--danger" :disabled="remove.isPending.value" @click="remove.mutate()">Remove</button>
      </div>
    </AppDialog>
  </section>
</template>
