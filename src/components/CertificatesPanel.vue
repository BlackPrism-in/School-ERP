<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { certificates } from '../api/endpoints'
import { CERTIFICATE } from '../lib/certificates'
import { fullDay, problemText } from '../lib/format'

/** Certificates given to one student, and the way to make one. */
const props = defineProps<{ studentId: string; active: boolean }>()
const list = useQuery({ queryKey: computed(() => ['students', props.studentId, 'certificates']), queryFn: () => certificates.forStudent(props.studentId) })
const given = computed(() => list.data.value?.data ?? [])
</script>

<template>
  <section class="ui-card" aria-labelledby="certificates">
    <div class="ui-card-head">
      <h2 id="certificates">Certificates and ID card</h2>
      <template v-if="active">
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/id-cards?student=${studentId}`">ID card</RouterLink>
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/students/${studentId}/certificates/bonafide`">Bonafide</RouterLink>
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/students/${studentId}/certificates/transfer`">Transfer certificate</RouterLink>
      </template>
    </div>
    <p v-if="list.isPending.value" class="ui-note">Loading…</p>
    <p v-else-if="list.isError.value" class="ui-problem" role="alert">{{ problemText(list.error.value) }}</p>
    <p v-else-if="!given.length" class="ui-note">No certificate has been given yet.</p>
    <ul v-else class="ui-rows">
      <li v-for="c in given" :key="c.id">
        <div><strong>{{ CERTIFICATE[c.kind] }}</strong><small>{{ c.number }}, {{ fullDay(c.issuedOn) }}</small></div>
        <span v-if="c.cancelled" class="ui-chip ui-chip--bad">Cancelled</span>
        <RouterLink class="ui-btn ui-btn--quiet ui-btn--small" :to="`/app/certificates/${c.id}`" :aria-label="`Open ${c.number}`">Open</RouterLink>
      </li>
    </ul>
  </section>
</template>
