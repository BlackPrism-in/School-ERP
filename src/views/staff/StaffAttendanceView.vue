<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StaffDayPanel from './StaffDayPanel.vue'
import StaffMonthPanel from './StaffMonthPanel.vue'

const route = useRoute()
const router = useRouter()
const TABS = [{ id: 'day', label: 'Mark a day' }, { id: 'month', label: 'Month sheet' }]
const tab = computed(() => (route.query.tab === 'month' ? 'month' : 'day'))
</script>

<template>
  <div>
    <div class="ui-head">
      <div>
        <h1>Staff attendance</h1>
        <p>Mark who came to work. Approved leave is filled in for you.</p>
      </div>
    </div>
    <div class="ui-tabs" role="group" aria-label="Staff attendance view">
      <button v-for="t in TABS" :key="t.id" type="button" :aria-pressed="t.id === tab" @click="router.replace({ query: { tab: t.id } })">{{ t.label }}</button>
    </div>
    <!-- Kept alive, so looking at the month does not lose marks not saved yet. -->
    <KeepAlive><StaffDayPanel v-if="tab === 'day'" /><StaffMonthPanel v-else /></KeepAlive>
  </div>
</template>
