<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, Settings } from 'lucide-vue-next'
import { alerts } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { can } from '../../session'
import { ALERT_KIND, ALERT_STATE } from '../../lib/alerts'
import { localPhone } from '../../lib/fees'
import { clock, fullDay, isoDay, plural } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { AlertRow } from '../../api/types'

/** Who was told, and who still needs a phone call: for a day, or for one notice. */
const props = defineProps<{ noticeId?: string }>()
// Opens on the school's own day, which the server knows and this device may not.
const picked = ref('')
const today = ref('')
const kind = ref('')
const log = useQuery({
  queryKey: computed(() => ['alerts', 'log', props.noticeId ?? picked.value, kind.value]),
  queryFn: () => alerts.log(props.noticeId ? { noticeId: props.noticeId } : { ...(picked.value ? { date: picked.value } : {}), ...(kind.value ? { kind: kind.value } : {}) }),
  // Keep looking while something is still on its way.
  refetchInterval: (q) => (q.state.data?.waiting ? 20_000 : false),
})
const d = computed(() => log.data.value)
watch(d, (v) => { if (v && !picked.value) today.value = v.date }, { immediate: true })
const toCall = computed(() => d.value?.data.filter((r) => r.toCall) ?? [])
const others = computed(() => d.value?.data.filter((r) => !r.toCall) ?? [])
const calls = computed(() => (d.value ? d.value.toCall + d.value.noLogin.length : 0))
const notReady = computed(() => log.error.value instanceof ApiError && log.error.value.status === 404)

const at = (iso: string) => {
  const t = new Date(iso)
  const time = clock(`${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`)
  return isoDay(t) === (props.noticeId ? isoDay() : picked.value || today.value) ? time : `${fullDay(isoDay(t))}, ${time}`
}
const about = (r: AlertRow) => [props.noticeId ? '' : (ALERT_KIND[r.kind] ?? r.kind), r.child].filter(Boolean).join(', ')
const why = (r: AlertRow) => {
  if (r.state === 'waiting') return new Date(r.goesAt) > new Date() ? `Goes ${at(r.goesAt)}` : ''
  if ((r.state === 'no_phone' || r.state === 'failed') && !r.toCall) return 'Another parent got it'
  return r.problem ?? ''
}
</script>

<template>
  <div>
    <RouterLink v-if="noticeId" to="/app/notices" class="ui-back"><ArrowLeft :size="16" /> Notices</RouterLink>
    <div class="ui-head">
      <div>
        <h1>{{ noticeId ? 'Who got this notice' : 'Alerts sent' }}</h1>
        <p v-if="d">
          <template v-if="d.notice">“{{ d.notice.title }}”. </template>
          <template v-if="d.total">Meant for {{ plural(d.total, 'person', 'people') }}<template v-if="d.opened">, {{ d.opened }} seen</template><template v-if="d.waiting">, {{ d.waiting }} still waiting</template>.</template>
        </p>
      </div>
      <RouterLink v-if="!noticeId && can('settings.manage')" to="/app/alerts/settings" class="ui-btn ui-btn--quiet"><Settings :size="16" /> Alert settings</RouterLink>
    </div>

    <form v-if="!noticeId" class="pick" @submit.prevent>
      <label class="ui-field">Day<input :value="picked || today" type="date" :max="today" required @change="picked = ($event.target as HTMLInputElement).value" /></label>
      <label class="ui-field">About
        <select v-model="kind"><option value="">Everything</option><option v-for="(label, key) in ALERT_KIND" :key="key" :value="key">{{ label }}</option></select>
      </label>
    </form>

    <LoadingPanel v-if="log.isPending.value" :rows="5" label="Loading alerts…" />
    <p v-else-if="notReady" class="ui-note">This page starts working once the server is updated.</p>
    <ErrorPanel v-else-if="log.isError.value" :error="log.error.value" @retry="log.refetch()" />
    <div v-else-if="d" class="ui-stack">
      <p v-if="!d.phoneAlerts && !d.whatsappOn" class="ui-problem" role="alert">Alerts are not switched on for this school yet, so parents are not being told. BlackPrism switches them on.</p>

      <section v-if="calls" class="ui-card" aria-labelledby="to-call">
        <div class="ui-card-head"><h2 id="to-call">{{ plural(calls, 'person', 'people') }} not reached</h2></div>
        <p class="ui-note">Call them if they need to know. Nobody else in the family got it either.</p>
        <ul class="ui-rows">
          <li v-for="r in toCall" :key="r.id">
            <div><strong>{{ r.name }}</strong><small>{{ about(r) }}</small></div>
            <small class="why">{{ r.problem ?? ALERT_STATE[r.state].label }}</small>
            <a v-if="r.phone" class="ui-btn ui-btn--quiet ui-btn--small" :href="`tel:${r.phone}`" :aria-label="`Call ${r.name}`">{{ localPhone(r.phone) }}</a>
          </li>
          <li v-for="n in d.noLogin" :key="n.studentId">
            <div><strong>{{ n.name ?? n.child }}</strong><small>Absent today, {{ n.child }}, {{ n.className }}</small></div>
            <small class="why">{{ n.name ? 'This parent has no sign-in yet' : 'No parent added' }}</small>
            <a v-if="n.phone" class="ui-btn ui-btn--quiet ui-btn--small" :href="`tel:${n.phone}`" :aria-label="`Call ${n.name}`">{{ localPhone(n.phone) }}</a>
            <RouterLink v-else class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/students/${n.studentId}`">Add a parent</RouterLink>
          </li>
        </ul>
      </section>

      <section v-if="others.length || !calls" class="ui-card" aria-labelledby="told">
        <div class="ui-card-head"><h2 id="told">{{ calls ? 'Everyone else' : 'Who it went to' }}</h2></div>
        <p v-if="!others.length" class="ui-note">{{ noticeId ? 'Nobody was alerted about this notice.' : 'No alerts on this day.' }}</p>
        <div v-else class="ui-scroll" tabindex="0" role="region" aria-label="Who it went to">
          <table class="ui-table">
            <thead><tr><th>Person</th><th v-if="!noticeId">About</th><th>Result</th><th>Time</th></tr></thead>
            <tbody>
              <tr v-for="r in others" :key="r.id">
                <td>{{ r.name }}</td>
                <td v-if="!noticeId">{{ about(r) }}</td>
                <td><span :class="['ui-chip', ALERT_STATE[r.state].chip]">{{ ALERT_STATE[r.state].label }}</span><br v-if="why(r)" /><small v-if="why(r)">{{ why(r) }}</small></td>
                <td class="time">{{ at(r.finishedAt ?? r.at) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="d.total > d.data.length" class="ui-note more">Showing {{ d.data.length }} of {{ d.total }}.</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; gap: 12px 16px; margin-bottom: 18px; }
.pick .ui-field { flex: 0 1 220px; }
.why { flex: 0 1 260px; }
.time { white-space: nowrap; }
.more { margin-top: 12px; }
.ui-problem { margin: 0; }
@media (max-width: 600px) { .why { flex-basis: 100%; } }
</style>
