<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft } from 'lucide-vue-next'
import { alerts } from '../../api/endpoints'
import { ALERT_KIND } from '../../lib/alerts'
import { clock, problemText } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

/** When alerts may go out, and which ones go by WhatsApp to parents without the app. */
const queryClient = useQueryClient()
const saved = useQuery({ queryKey: ['alerts', 'settings'], queryFn: alerts.settings })
const s = computed(() => saved.data.value)
const LANGUAGE = { en: 'English', bn: 'বাংলা (Bengali)', hi: 'हिन्दी (Hindi)' } as const

const form = ref({ quiet: true, from: '21:00', to: '07:00', kinds: [] as string[], language: 'en' as keyof typeof LANGUAGE, on: false, limit: 100 })
watch(s, (v) => {
  if (!v) return
  form.value = {
    quiet: v.quietFrom !== null, from: v.quietFrom ?? '21:00', to: v.quietTo ?? '07:00',
    kinds: [...v.whatsappKinds], language: v.whatsappLanguage, on: v.whatsappOn, limit: v.whatsappDailyLimit,
  }
}, { immediate: true })

const ok = computed(() => {
  const f = form.value
  return (!f.quiet || (f.from && f.to && f.from !== f.to)) && Number.isInteger(f.limit) && f.limit >= 1
})
const message = ref('')
const problem = ref('')
const save = useMutation({
  mutationFn: () => {
    const f = form.value
    return alerts.saveSettings({
      quietFrom: f.quiet ? f.from : null, quietTo: f.quiet ? f.to : null,
      whatsappKinds: f.kinds, whatsappLanguage: f.language,
      ...(s.value?.canSwitchWhatsapp ? { whatsappOn: f.on, whatsappDailyLimit: f.limit } : {}),
    })
  },
  onSuccess: async () => {
    problem.value = ''
    await queryClient.invalidateQueries({ queryKey: ['alerts'] })
    message.value = 'Saved.'
  },
  onError: (e) => { message.value = ''; problem.value = problemText(e) },
})
</script>

<template>
  <div>
    <RouterLink to="/app/alerts" class="ui-back"><ArrowLeft :size="16" /> Alerts sent</RouterLink>
    <div class="ui-head">
      <div>
        <h1>Alert settings</h1>
        <p>Parents and staff are alerted in the EduNova app. WhatsApp is for parents who don’t have it.</p>
      </div>
    </div>

    <LoadingPanel v-if="saved.isPending.value" :rows="4" />
    <ErrorPanel v-else-if="saved.isError.value" :error="saved.error.value" @retry="saved.refetch()" />
    <form v-else-if="s" class="ui-stack" @submit.prevent="save.mutate()" @input="message = ''">
      <p v-if="!s.phoneAlerts" class="ui-problem" role="alert">App alerts are not switched on for this server yet. BlackPrism switches them on.</p>

      <section class="ui-card" aria-labelledby="quiet">
        <div class="ui-card-head"><h2 id="quiet">Quiet hours</h2></div>
        <div class="ui-form">
          <label class="ui-check wide"><input v-model="form.quiet" type="checkbox" /> Hold alerts at night</label>
          <template v-if="form.quiet">
            <label class="ui-field">From<input v-model="form.from" type="time" required /></label>
            <label class="ui-field">Until<input v-model="form.to" type="time" required /></label>
          </template>
          <p class="ui-note">
            <template v-if="form.quiet && form.from && form.to">Notices, homework, results and fee alerts written after {{ clock(form.from) }} go out at {{ clock(form.to) }}. </template>
            Absences, payments, leave, cover lessons and urgent notices always go at once.
          </p>
        </div>
      </section>

      <section class="ui-card" aria-labelledby="whatsapp">
        <div class="ui-card-head">
          <h2 id="whatsapp">WhatsApp for parents without the app</h2>
          <span :class="['ui-chip', s.whatsappOn && s.whatsappConnected ? 'ui-chip--good' : '']">{{ s.whatsappOn && s.whatsappConnected ? 'On' : 'Off' }}</span>
        </div>
        <p v-if="!s.whatsappConnected" class="ui-note">WhatsApp is not connected to this server.</p>
        <p v-else-if="s.whatsappOn" class="ui-note">{{ s.whatsappUsed }} of {{ s.whatsappDailyLimit }} messages used in the last 24 hours.</p>
        <p v-else-if="!s.canSwitchWhatsapp" class="ui-note">Each message costs money, so BlackPrism switches this on. You can choose what it will send now.</p>

        <div class="ui-form">
          <template v-if="s.canSwitchWhatsapp">
            <label class="ui-check wide"><input v-model="form.on" type="checkbox" :disabled="!s.whatsappConnected" /> Send WhatsApp messages for this school</label>
            <label class="ui-field">Most messages in a day<input v-model.number="form.limit" type="number" min="1" max="100000" required /></label>
            <p class="ui-note">Sign-in codes use the same daily allowance from Meta, so keep this well below it. Each message is charged to BlackPrism, and Meta must approve its wording first.</p>
            <p v-if="!s.whatsappReports" class="ui-note">Delivery reports from Meta are not connected yet. Messages will show as “Sent on WhatsApp” even if they never arrive.</p>
          </template>
          <label class="ui-field">Language<select v-model="form.language"><option v-for="(label, key) in LANGUAGE" :key="key" :value="key">{{ label }}</option></select></label>
          <fieldset class="wide">
            <legend>Send these by WhatsApp</legend>
            <div v-for="m in s.messages" :key="m.kind" class="kind">
              <label class="ui-check"><input v-model="form.kinds" type="checkbox" :value="m.kind" /> {{ ALERT_KIND[m.kind] ?? m.kind }}</label>
              <p :lang="form.language">{{ m.text[form.language] }}</p>
            </div>
          </fieldset>
          <p class="ui-note">Parents must have agreed to get WhatsApp messages from the school, for example on the admission form. A parent who replies STOP, or asks the office, gets no more: the switch is on the student’s page.</p>
        </div>
      </section>

      <div>
        <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
        <p v-if="message" class="ui-done" role="status">{{ message }}</p>
        <div class="ui-actions"><button class="ui-btn" :disabled="!ok || save.isPending.value">Save settings</button></div>
      </div>
    </form>
  </div>
</template>

<style scoped>
form > .ui-problem { margin: 0; }
fieldset { margin: 0; padding: 0; border: 0; min-width: 0; }
legend { margin-bottom: 4px; padding: 0; font-size: 0.9rem; font-weight: 600; color: var(--ink); }
.kind { padding: 11px 0; border-top: 1px solid var(--line); }
.kind:first-of-type { border-top: 0; }
.kind p { margin: 4px 0 0 27px; max-width: 72ch; color: var(--slate); font-size: 0.9rem; line-height: 1.5; overflow-wrap: anywhere; }
</style>
