<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { keepPreviousData, useQuery } from '@tanstack/vue-query'
import { IdCard, Plus } from 'lucide-vue-next'
import { certificates, students } from '../../api/endpoints'
import { CERTIFICATE } from '../../lib/certificates'
import { fullDay, plural } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { CertificateKind } from '../../api/types'

/** The register of every certificate the school has issued. */
const kind = ref<CertificateKind | ''>('')
const search = ref('')
const page = ref(1)
watch([kind, search], () => (page.value = 1))
const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['certificates', kind.value, search.value.trim(), page.value]),
  queryFn: () => certificates.list({ kind: kind.value || undefined, q: search.value.trim() || undefined, page: page.value }),
  placeholderData: keepPreviousData,
})
const pages = computed(() => Math.ceil((data.value?.total ?? 0) / (data.value?.pageSize ?? 50)))

const choosing = ref(false)
const who = ref('')
const found = useQuery({
  queryKey: computed(() => ['students', 'certificate-for', who.value.trim()]),
  queryFn: () => students.list({ q: who.value.trim(), status: 'active', pageSize: 8 }),
  enabled: computed(() => choosing.value && who.value.trim().length > 1),
})
function choose() {
  who.value = ''
  choosing.value = true
}
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Certificates and ID cards</h1>
      <p>Everything the school has issued stays here, with its number.</p>
    </div>
    <RouterLink class="ui-btn ui-btn--quiet" to="/app/id-cards"><IdCard :size="17" /> ID cards</RouterLink>
    <button type="button" class="ui-btn" @click="choose"><Plus :size="17" /> New certificate</button>
  </div>

  <div class="filters">
    <label class="ui-field">Find<input v-model="search" type="search" maxlength="120" placeholder="Name, admission number or certificate number" /></label>
    <label class="ui-field">Type
      <select v-model="kind"><option value="">All</option><option v-for="(label, k) in CERTIFICATE" :key="k" :value="k">{{ label }}</option></select>
    </label>
  </div>

  <LoadingPanel v-if="isPending" :rows="4" label="Loading certificates…" />
  <ErrorPanel v-else-if="isError" :error="error" context="Could not load certificates" @retry="refetch" />
  <section v-else-if="data" class="ui-card">
    <p v-if="!data.data.length" class="ui-note">{{ search.trim() || kind ? 'No certificate matches.' : 'No certificate has been issued yet.' }}</p>
    <template v-else>
      <p class="ui-note">{{ plural(data.total, 'certificate') }}</p>
      <ul class="ui-rows">
        <li v-for="c in data.data" :key="c.id">
          <div>
            <strong>{{ c.studentName }}</strong>
            <small>{{ CERTIFICATE[c.kind] }} {{ c.number }}, {{ fullDay(c.issuedOn) }}, by {{ c.issuedBy }}</small>
            <small v-if="c.cancelled" class="why">Cancelled: {{ c.cancelReason }}</small>
          </div>
          <span v-if="c.cancelled" class="ui-chip ui-chip--bad">Cancelled</span>
          <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/certificates/${c.id}`" :aria-label="`Open ${c.number}`">Open</RouterLink>
        </li>
      </ul>
      <div v-if="pages > 1" class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="page === 1" @click="page--">Newer</button>
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="page >= pages" @click="page++">Older</button>
      </div>
    </template>
  </section>

  <AppDialog v-if="choosing" title="Who is it for?" @close="choosing = false">
    <label class="ui-field">Student<input v-model="who" type="search" maxlength="120" placeholder="Name or admission number" /></label>
    <p v-if="found.isError.value" class="ui-problem" role="alert">Could not search. Try again.</p>
    <p v-else-if="found.data.value && !found.data.value.data.length" class="ui-note none">No student here matches.</p>
    <ul v-else-if="found.data.value" class="ui-rows ui-rows--tall">
      <li v-for="s in found.data.value.data" :key="s.id">
        <div><strong>{{ [s.firstName, s.lastName].filter(Boolean).join(' ') }}</strong><small>{{ s.className ? `${s.className} ${s.sectionName}` : 'No class' }}, {{ s.admissionNo }}</small></div>
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/students/${s.id}/certificates/bonafide`">Bonafide</RouterLink>
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/students/${s.id}/certificates/transfer`">Transfer</RouterLink>
      </li>
    </ul>
  </AppDialog>
</template>

<style scoped>
.filters { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
.filters .ui-field:first-child { flex: 1 1 260px; max-width: 460px; }
.filters .ui-field { flex: 0 1 220px; }
.why { display: block; }
.none { margin-top: 12px; }
</style>
